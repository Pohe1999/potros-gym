import assert from 'node:assert/strict'
import test from 'node:test'
import { PLANS, calculatePrice } from '../src/pricing.js'

test('las tarifas nuevas conservan los demás planes', () => {
  assert.equal(PLANS.visita.price, 40)
  assert.equal(PLANS.anual.price, 3800)
  assert.equal(PLANS.mensual.price, 500)
  assert.equal(PLANS.semana.price, 150)
  assert.equal(PLANS['15dias'].price, 250)
  assert.equal(PLANS.mensualPromo.price, 400)
  assert.equal(PLANS.estudiante.price, 350)
  assert.equal(PLANS.hotSale.price, 425)
  assert.equal(PLANS.parejas.price, 400)
})

test('todos los planes de membresía cotizan 1 y 24 períodos con descuento opcional', () => {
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
      assert.deepEqual(calculatePrice(planType, quantity, anniversaryDiscount), {
        baseAmount, discountAmount: anniversaryDiscount ? 50 : 0, amount,
      }, `${planType}, ${quantity} períodos, aniversario=${anniversaryDiscount}`)
    }
  }
})

test('el aniversario es opcional y resta $50 una sola vez al total', () => {
  assert.deepEqual(calculatePrice('mensual'), {
    baseAmount: 500, discountAmount: 0, amount: 500,
  })
  assert.deepEqual(calculatePrice('anual', 1, false), {
    baseAmount: 3800, discountAmount: 0, amount: 3800,
  })
  assert.deepEqual(calculatePrice('mensual', 1, true), {
    baseAmount: 500, discountAmount: 50, amount: 450,
  })
  assert.deepEqual(calculatePrice('anual', 1, true), {
    baseAmount: 3800, discountAmount: 50, amount: 3750,
  })
  assert.deepEqual(calculatePrice('mensual', 2, true), {
    baseAmount: 1000, discountAmount: 50, amount: 950,
  })
  assert.deepEqual(calculatePrice('mensual', 24, true), {
    baseAmount: 12000, discountAmount: 50, amount: 11950,
  })
})

test('visita cuesta $40 y no acepta aniversario', () => {
  assert.deepEqual(calculatePrice('visita'), {
    baseAmount: 40, discountAmount: 0, amount: 40,
  })
  assert.throws(() => calculatePrice('visita', 1, true))
})

test('solo admite planes propios de la tabla', () => {
  for (const planType of ['desconocido', '__proto__', 'constructor', 'toString', '', null, {}, ['mensual']]) {
    assert.throws(() => calculatePrice(planType), `plan inválido: ${JSON.stringify(planType)}`)
  }
})

test('la cantidad es un entero entre 1 y 24, sin coerción ni desbordamiento', () => {
  for (const quantity of [0, -1, 1.5, 25, Infinity, NaN, '2', '9'.repeat(400), true, null]) {
    assert.throws(() => calculatePrice('mensual', quantity), `cantidad inválida: ${String(quantity)}`)
  }
})

test('la selección de aniversario exige un booleano', () => {
  for (const selection of ['true', 'false', 1, 0, null, {}, []]) {
    assert.throws(() => calculatePrice('mensual', 1, selection), `selección inválida: ${JSON.stringify(selection)}`)
  }
})
