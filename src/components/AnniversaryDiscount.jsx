import { useId } from 'react'

export default function AnniversaryDiscount({
  checked,
  onChange,
  pricing,
  disabled = false,
  paymentEnabled = true,
  quantity = 1,
}) {
  const inputId = useId()
  const helpId = `${inputId}-help`
  const money = value => `$${value.toLocaleString('es-MX')}`

  return (
    <div className="space-y-3">
      <div className={`rounded-xl border border-white/[0.07] bg-white/[0.03] p-3 ${disabled || !paymentEnabled ? 'opacity-50' : ''}`}>
        <label htmlFor={inputId} className="flex items-start gap-3 cursor-pointer">
          <input
            id={inputId}
            type="checkbox"
            checked={checked}
            onChange={event => onChange(event.target.checked)}
            disabled={disabled || !paymentEnabled}
            aria-describedby={helpId}
            className="mt-0.5 h-4 w-4 flex-shrink-0 accent-potros-red rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-potros-red focus-visible:ring-offset-2 focus-visible:ring-offset-potros-surface disabled:cursor-not-allowed"
          />
          <span className="text-sm font-semibold text-white/80">Aplicar descuento de aniversario</span>
        </label>
        <p id={helpId} className="mt-1 pl-7 text-xs text-white/60">
          {paymentEnabled ? '$50 menos en este cobro' : 'Activa Registrar pago para aplicar el descuento.'}
        </p>
      </div>

      {paymentEnabled ? (
        <dl aria-live="polite" aria-atomic="true" className="space-y-2 rounded-xl border border-white/[0.06] bg-white/[0.03] p-4 text-sm tabular-nums">
          <div className="flex items-center justify-between gap-3 text-white/60">
            <dt>Precio original{quantity > 1 ? ` · ${quantity} períodos` : ''}</dt>
            <dd className="font-semibold text-white/80">{money(pricing.baseAmount)}</dd>
          </div>
          <div className="flex items-center justify-between gap-3 text-white/60">
            <dt>Descuento de aniversario</dt>
            <dd className={pricing.discountAmount > 0 ? 'font-semibold text-emerald-400' : 'text-white/60'}>
              {pricing.discountAmount > 0 ? '−' : ''}{money(pricing.discountAmount)}
            </dd>
          </div>
          <div className="flex items-center justify-between gap-3 border-t border-white/[0.07] pt-3">
            <dt className="font-semibold text-white/80">Total a cobrar</dt>
            <dd className="text-2xl font-extrabold text-potros-red">{money(pricing.amount)}</dd>
          </div>
        </dl>
      ) : (
        <p className="text-xs text-white/60">La renovación se guardará sin registrar un pago.</p>
      )}
    </div>
  )
}
