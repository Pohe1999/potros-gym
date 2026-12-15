// Tarifas para cobros nuevos. Los reportes usan el importe guardado en cada pago.
// Módulo puro compartido con el frontend: no importar dependencias del servidor.
export const PLANS = {
  visita:       { days: 0,   months: 0,  price: 40,   label: 'Visita' },
  semana:       { days: 7,   months: 0,  price: 150,  label: '1 Semana' },
  '15dias':     { days: 15,  months: 0,  price: 250,  label: '15 Días' },
  mensualPromo: { days: 30,  months: 1,  price: 400,  label: 'Mensual Promo' },
  estudiante:   { days: 30,  months: 1,  price: 350,  label: 'Promo Estudiantes' },
  mensual:      { days: 30,  months: 1,  price: 500,  label: 'Mensual' },
  hotSale:      { days: 30,  months: 1,  price: 425,  label: 'Mensual Hot Sale 🔥' },
  parejas:      { days: 30,  months: 1,  price: 400,  label: 'Parejas o Más' },
  anual:        { days: 365, months: 12, price: 3800, label: 'Anual' }
}

export const ANNIVERSARY_DISCOUNT = 50

export function calculatePrice(planType, quantity = 1, anniversaryDiscount = false) {
  if (typeof planType !== 'string' || !Object.hasOwn(PLANS, planType)) {
    throw new Error('Plan inválido')
  }
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > 24) {
    throw new Error('La cantidad debe ser un entero entre 1 y 24')
  }
  if (typeof anniversaryDiscount !== 'boolean') {
    throw new Error('El descuento de aniversario debe ser verdadero o falso')
  }
  if (anniversaryDiscount && planType === 'visita') {
    throw new Error('El descuento de aniversario aplica a membresías; la visita cuesta $40')
  }

  const baseAmount = PLANS[planType].price * quantity
  const discountAmount = anniversaryDiscount ? ANNIVERSARY_DISCOUNT : 0
  return { baseAmount, discountAmount, amount: baseAmount - discountAmount }
}
