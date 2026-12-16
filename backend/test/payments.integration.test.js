import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { createServer } from 'node:net'
import { fileURLToPath } from 'node:url'
import { setTimeout as delay } from 'node:timers/promises'
import test from 'node:test'
import mongoose from 'mongoose'
import { Member, Payment, QuickVisit, Visit } from '../src/models.js'

const backendDirectory = fileURLToPath(new URL('../', import.meta.url))
const serializable = value => JSON.parse(JSON.stringify(value))

async function availablePort() {
  const probe = createServer()
  await new Promise((resolve, reject) => {
    probe.once('error', reject)
    probe.listen(0, '127.0.0.1', resolve)
  })
  const port = probe.address().port
  await new Promise((resolve, reject) => probe.close(error => error ? reject(error) : resolve()))
  return port
}

async function stopServer(child) {
  if (!child || child.exitCode !== null || child.signalCode !== null) return
  const stopped = new Promise(resolve => child.once('exit', resolve))
  child.kill('SIGTERM')
  const forceStop = setTimeout(() => child.kill('SIGKILL'), 1500)
  try {
    await stopped
  } finally {
    clearTimeout(forceStop)
  }
}

test('altas, renovaciones y visitas respetan tarifas nuevas sin reescribir históricos', { timeout: 45000 }, async t => {
  // Ignorar cualquier URI heredado o .env: esta prueba solo puede usar Mongo local.
  const databaseName = `potros_anniversary_test_${randomUUID().replaceAll('-', '')}`
  const mongoUri = `mongodb://127.0.0.1:27017/${databaseName}`
  let child
  let ownsDatabase = false
  let serverOutput = ''

  t.after(async () => {
    await stopServer(child)
    try {
      if (ownsDatabase && mongoose.connection.readyState === 1) {
        assert.match(databaseName, /^potros_anniversary_test_[a-f0-9]{32}$/)
        assert.equal(mongoose.connection.host, '127.0.0.1')
        assert.equal(mongoose.connection.db.databaseName, databaseName)
        await mongoose.connection.db.dropDatabase()
      }
    } finally {
      await mongoose.disconnect()
    }
  })

  await mongoose.connect(mongoUri, { serverSelectionTimeoutMS: 3000 })
  assert.deepEqual(await mongoose.connection.db.listCollections().toArray(), [], 'la base de prueba debe ser nueva')
  ownsDatabase = true

  // Inserciones crudas para representar documentos anteriores a campos de descuento.
  await Member.collection.insertOne({
    id: 'socio-historico', firstName: 'SOCIO', paterno: 'HISTORICO', materno: 'PRUEBA',
    phone: '5500000000', email: '', planType: 'anual', price: 5000,
    joinDate: '2025-12-15', expiry: '2026-12-15', createdAt: '2025-12-15T10:00:00',
  })
  const historicPayment = await Payment.collection.insertOne({
    memberId: 'socio-historico', memberName: 'SOCIO HISTORICO PRUEBA',
    at: '2025-12-15T10:00:00', type: 'anual', amount: 5000, createdAt: '2025-12-15T10:00:00',
  })
  const historicQuickVisit = await QuickVisit.collection.insertOne({
    name: 'VISITA HISTORICA', at: '2025-12-15T11:00:00', amount: 40, createdAt: '2025-12-15T11:00:00',
  })

  const originalPayment = serializable(await Payment.collection.findOne({ _id: historicPayment.insertedId }))
  const originalQuickVisit = serializable(await QuickVisit.collection.findOne({ _id: historicQuickVisit.insertedId }))

  async function assertHistoryUnchanged() {
    assert.deepEqual(serializable(await Payment.collection.findOne({ _id: historicPayment.insertedId })), originalPayment)
    assert.deepEqual(serializable(await QuickVisit.collection.findOne({ _id: historicQuickVisit.insertedId })), originalQuickVisit)
  }

  const port = await availablePort()
  const baseUrl = `http://127.0.0.1:${port}`
  child = spawn(process.execPath, ['src/server.js'], {
    cwd: backendDirectory,
    env: { ...process.env, MONGO_URI: mongoUri, PORT: String(port), HOST: '127.0.0.1', NODE_ENV: 'test' },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  for (const stream of [child.stdout, child.stderr]) {
    stream.on('data', chunk => { serverOutput = (serverOutput + chunk.toString()).slice(-8000) })
  }
  let startupError
  child.on('error', error => { startupError = error })

  async function request(path, { method = 'GET', body } = {}) {
    const response = await fetch(`${baseUrl}${path}`, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(3000),
    })
    const text = await response.text()
    return { status: response.status, body: text ? JSON.parse(text) : null }
  }

  let ready = false
  for (let attempt = 0; attempt < 50; attempt++) {
    if (startupError) throw startupError
    if (child.exitCode !== null) throw new Error(`La API de prueba terminó durante el arranque: ${serverOutput}`)
    try {
      const response = await request('/members')
      if (response.status === 200) { ready = true; break }
    } catch { /* esperar hasta que API y Mongo estén disponibles */ }
    await delay(100)
  }
  assert.ok(ready, `La API local no inició: ${serverOutput}`)

  const memberPayload = overrides => ({
    firstName: 'NUEVO', paterno: 'SOCIO', materno: 'PRUEBA', phone: '5500000001',
    joinDate: '2026-12-15', planType: 'mensual', ...overrides,
  })

  async function databaseSnapshot() {
    const collections = await Promise.all([Member, Payment, QuickVisit, Visit].map(model => (
      model.collection.find({}).sort({ _id: 1 }).toArray()
    )))
    return serializable(collections)
  }

  async function expectRejected(path, method, body) {
    const before = await databaseSnapshot()
    const response = await request(path, { method, body })
    assert.equal(response.status, 400, `${method} ${path} debe rechazar ${JSON.stringify(body)}`)
    assert.equal(typeof response.body.error, 'string')
    assert.deepEqual(await databaseSnapshot(), before, 'un rechazo no debe crear, modificar ni borrar documentos')
    await assertHistoryUnchanged()
  }

  await t.test('las lecturas conservan importes históricos y no inventan metadatos', async () => {
    const plans = await request('/plans')
    assert.equal(plans.body.visita.price, 80)
    assert.equal(plans.body.anual.price, 3800)
    const payments = await request('/payments')
    const oldPayment = payments.body.find(row => row._id === originalPayment._id)
    assert.deepEqual(oldPayment, originalPayment)
    assert.equal(oldPayment.amount, 5000)
    assert.equal(Object.hasOwn(oldPayment, 'discountAmount'), false)
    assert.equal(Object.hasOwn(oldPayment, 'baseAmount'), false)
    assert.equal(Object.hasOwn(oldPayment, 'discountReason'), false)
    const quickVisits = await request('/quick-visits')
    const oldQuickVisit = quickVisits.body.find(row => row._id === originalQuickVisit._id)
    assert.deepEqual(oldQuickVisit, { ...originalQuickVisit, id: originalQuickVisit._id })
    assert.equal(oldQuickVisit.amount, 40)
    const members = await request('/members')
    assert.deepEqual(members.body.find(row => row.id === 'socio-historico').payments, [{
      id: originalPayment._id, at: originalPayment.at, type: originalPayment.type, amount: originalPayment.amount,
    }])
    await assertHistoryUnchanged()
  })

  await t.test('editar datos de contacto no recalcula el precio de una membresía anterior', async () => {
    const response = await request('/members/socio-historico', {
      method: 'PUT', body: { phone: '5500000002' },
    })
    assert.equal(response.status, 200)
    assert.equal(response.body.price, 5000)
    assert.equal(response.body.expiry, '2026-12-15')
    await assertHistoryUnchanged()
  })

  await t.test('altas sin descuento, con descuento y de varias mensualidades guardan el cobro efectivo', async () => {
    const examples = [
      { planType: 'mensual', amount: 500 },
      { planType: 'anual', amount: 3800 },
      { planType: 'mensual', anniversaryDiscount: true, amount: 450, baseAmount: 500 },
      { planType: 'anual', anniversaryDiscount: true, amount: 3750, baseAmount: 3800 },
      { planType: 'mensual', quantity: 2, anniversaryDiscount: true, amount: 950, baseAmount: 1000 },
    ]
    for (const example of examples) {
      const { amount, baseAmount, ...selection } = example
      const response = await request('/members', { method: 'POST', body: memberPayload(selection) })
      assert.equal(response.status, 201)
      assert.equal(response.body.price, amount)
      const member = await Member.findOne({ id: response.body.id }).lean()
      const payments = await Payment.find({ memberId: response.body.id }).lean()
      assert.equal(member.price, amount)
      assert.equal(payments.length, 1)
      assert.equal(payments[0].amount, amount)
      if (selection.anniversaryDiscount) {
        assert.equal(payments[0].baseAmount, baseAmount)
        assert.equal(payments[0].discountAmount, 50)
        assert.equal(payments[0].discountReason, 'anniversary')
      }
      await assertHistoryUnchanged()
    }
  })

  await t.test('cada membresía conserva su cobro real para 1 y 24 períodos con o sin aniversario', async () => {
    const cases = [
      ['semana', 150, 100, 3600, 3550],
      ['15dias', 250, 200, 6000, 5950],
      ['mensualPromo', 400, 350, 9600, 9550],
      ['estudiante', 350, 300, 8400, 8350],
      ['mensual', 500, 450, 12000, 11950],
      ['hotSale', 425, 375, 10200, 10150],
      ['parejas', 400, 350, 9600, 9550],
      ['anual', 3800, 3750, 91200, 91150],
    ]
    for (const [planType, regular, discounted, regular24, discounted24] of cases) {
      for (const [quantity, baseAmount, anniversaryDiscount, amount] of [
        [1, regular, false, regular],
        [1, regular, true, discounted],
        [24, regular24, false, regular24],
        [24, regular24, true, discounted24],
      ]) {
        const label = `${planType}, ${quantity} períodos, aniversario=${anniversaryDiscount}`
        const response = await request('/members', {
          method: 'POST', body: memberPayload({ planType, quantity, anniversaryDiscount }),
        })
        assert.equal(response.status, 201, label)
        assert.equal(response.body.price, amount, label)
        assert.equal(response.body.payments[0].amount, amount, label)
        const member = await Member.findOne({ id: response.body.id }).lean()
        const payments = await Payment.find({ memberId: response.body.id }).lean()
        assert.equal(member.price, amount, label)
        assert.equal(payments.length, 1, label)
        assert.equal(payments[0].amount, amount, label)
        if (anniversaryDiscount) {
          assert.equal(payments[0].baseAmount, baseAmount, label)
          assert.equal(payments[0].discountAmount, 50, label)
          assert.equal(payments[0].discountReason, 'anniversary', label)
        } else {
          assert.equal(payments[0].discountAmount ?? 0, 0, label)
          assert.equal(Object.hasOwn(payments[0], 'discountReason'), false, label)
        }
      }
    }
    await assertHistoryUnchanged()
  })

  await t.test('renovar con aniversario agrega un pago nuevo y conserva el pago anual anterior', async () => {
    const updated = await request('/members/socio-historico', {
      method: 'PUT', body: { planType: 'anual', joinDate: '2026-12-16', anniversaryDiscount: true },
    })
    assert.equal(updated.status, 200)
    assert.equal(updated.body.price, 3750)
    assert.equal(await Payment.countDocuments({ memberId: 'socio-historico' }), 1)
    const paid = await request('/members/socio-historico/payment', {
      method: 'POST', body: { type: 'anual', anniversaryDiscount: true, amount: 1 },
    })
    assert.equal(paid.status, 200)
    const newPayment = await Payment.findOne({ memberId: 'socio-historico', _id: { $ne: historicPayment.insertedId } }).lean()
    assert.equal(newPayment.amount, 3750)
    assert.equal(newPayment.baseAmount, 3800)
    assert.equal(newPayment.discountAmount, 50)
    assert.equal(newPayment.discountReason, 'anniversary')
    await assertHistoryUnchanged()
  })

  await t.test('un pago posterior sin selección no hereda el descuento ni confía en amount del cliente', async () => {
    const before = new Set((await Payment.find({ memberId: 'socio-historico' }).lean()).map(row => row._id.toString()))
    const response = await request('/members/socio-historico/payment', {
      method: 'POST', body: { type: 'mensual', amount: -500 },
    })
    assert.equal(response.status, 200)
    const payment = (await Payment.find({ memberId: 'socio-historico' }).lean()).find(row => !before.has(row._id.toString()))
    assert.equal(payment.amount, 500)
    assert.notEqual(payment.discountReason, 'anniversary')
    await assertHistoryUnchanged()
  })

  await t.test('renovar sin pago no altera el libro de pagos y otra renovación no hereda aniversario', async () => {
    const beforePayments = serializable(await Payment.collection.find({}).sort({ _id: 1 }).toArray())
    const beforeVisits = serializable(await Visit.collection.find({}).sort({ _id: 1 }).toArray())
    const unpaidRenewal = await request('/members/socio-historico', {
      method: 'PUT', body: { planType: 'mensual', joinDate: '2026-12-15', anniversaryDiscount: true },
    })
    assert.equal(unpaidRenewal.status, 200)
    assert.equal(unpaidRenewal.body.price, 450)
    assert.equal(unpaidRenewal.body.expiry, '2027-01-15')
    assert.deepEqual(serializable(await Payment.collection.find({}).sort({ _id: 1 }).toArray()), beforePayments)
    assert.deepEqual(serializable(await Visit.collection.find({}).sort({ _id: 1 }).toArray()), beforeVisits)

    const nextRenewal = await request('/members/socio-historico', {
      method: 'PUT', body: { planType: 'anual', joinDate: '2027-01-16' },
    })
    assert.equal(nextRenewal.status, 200)
    assert.equal(nextRenewal.body.price, 3800)
    assert.equal(nextRenewal.body.expiry, '2028-01-16')
    const paid = await request('/members/socio-historico/payment', {
      method: 'POST', body: { type: 'anual' },
    })
    assert.equal(paid.status, 200)
    const afterPayments = serializable(await Payment.collection.find({}).sort({ _id: 1 }).toArray())
    const previousIds = new Set(beforePayments.map(payment => payment._id))
    const added = afterPayments.filter(payment => !previousIds.has(payment._id))
    assert.equal(added.length, 1)
    assert.equal(added[0].amount, 3800)
    assert.equal(Object.hasOwn(added[0], 'discountReason'), false)
    assert.deepEqual(afterPayments.filter(payment => previousIds.has(payment._id)), beforePayments)
    await assertHistoryUnchanged()
  })

  await t.test('las visitas nuevas cuestan $80 y conservan las históricas de $40', async () => {
    for (const suppliedAmount of [undefined, 40, -80]) {
      const response = await request('/quick-visits', {
        method: 'POST', body: { name: `VISITANTE ${String(suppliedAmount)}`, amount: suppliedAmount },
      })
      assert.equal(response.status, 201)
      assert.equal(response.body.amount, 80)
      assert.equal((await QuickVisit.findById(response.body.id).lean()).amount, 80)
    }
    const before = new Set((await Payment.find({ memberId: 'socio-historico' }).lean()).map(row => row._id.toString()))
    const visit = await request('/members/socio-historico/visit', {
      method: 'POST', body: { method: 'manual', paymentType: 'visita', amount: 40 },
    })
    assert.equal(visit.status, 200)
    const visitPayment = (await Payment.find({ memberId: 'socio-historico' }).lean()).find(row => !before.has(row._id.toString()))
    assert.equal(visitPayment.type, 'visita')
    assert.equal(visitPayment.amount, 80)
    const direct = await request('/members/socio-historico/payment', {
      method: 'POST', body: { type: 'visita', amount: 40 },
    })
    assert.equal(direct.status, 200)
    const visitPayments = await Payment.find({ memberId: 'socio-historico', type: 'visita' }).lean()
    assert.equal(visitPayments.length, 2)
    assert.ok(visitPayments.every(row => row.amount === 80))
    await assertHistoryUnchanged()
  })

  await t.test('valida planes, cantidades y selección antes de escribir', async () => {
    for (const planType of ['desconocido', '__proto__', 'constructor', 'toString']) {
      await expectRejected('/members', 'POST', memberPayload({ planType }))
      await expectRejected('/members/socio-historico/payment', 'POST', { type: planType })
      await expectRejected('/members/socio-historico', 'PUT', { planType })
      await expectRejected('/members/socio-historico/visit', 'POST', { paymentType: planType })
    }
    for (const quantity of [0, -1, 1.5, 25, '2', '9'.repeat(400), true, null]) {
      await expectRejected('/members', 'POST', memberPayload({ quantity }))
    }
    for (const anniversaryDiscount of ['true', 'false', 1, null]) {
      await expectRejected('/members', 'POST', memberPayload({ anniversaryDiscount }))
      await expectRejected('/members/socio-historico/payment', 'POST', { type: 'mensual', anniversaryDiscount })
      await expectRejected('/members/socio-historico', 'PUT', { planType: 'mensual', anniversaryDiscount })
    }
    await expectRejected('/members', 'POST', memberPayload({ planType: 'visita', anniversaryDiscount: true }))
    await expectRejected('/members/socio-historico/payment', 'POST', { type: 'visita', anniversaryDiscount: true })
  })

  await assertHistoryUnchanged()
})
