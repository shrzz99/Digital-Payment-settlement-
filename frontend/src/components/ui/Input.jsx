import { forwardRef, useId } from 'react'

const Input = forwardRef(function Input(
  { label, hint, error, icon: Icon, suffix, className = '', id, ...props },
  ref,
) {
  const generatedId = useId()
  const inputId = id || generatedId
  return (
    <div className={className}>
      {label && (
        <label htmlFor={inputId} className="label-base">
          {label}
        </label>
      )}
      <div className="relative">
        {Icon && <Icon className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" />}
        <input
          ref={ref}
          id={inputId}
          className={`input-base ${Icon ? 'pl-9' : ''} ${suffix ? 'pr-12' : ''} ${error ? 'border-danger-solid focus:border-danger-solid focus:ring-danger-bg' : ''}`}
          {...props}
        />
        {suffix && <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs text-ink-400">{suffix}</span>}
      </div>
      {error ? (
        <p className="mt-1 text-xs text-danger-text">{error}</p>
      ) : hint ? (
        <p className="mt-1 text-xs leading-relaxed text-ink-500">{hint}</p>
      ) : null}
    </div>
  )
})

export default Input
