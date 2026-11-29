import { forwardRef, useId } from 'react'
import { ChevronDown } from 'lucide-react'

const Select = forwardRef(function Select(
  { label, hint, error, options = [], placeholder, className = '', id, children, ...props },
  ref,
) {
  const generatedId = useId()
  const selectId = id || generatedId
  return (
    <div className={className}>
      {label && (
        <label htmlFor={selectId} className="label-base">
          {label}
        </label>
      )}
      <div className="relative">
        <select
          ref={ref}
          id={selectId}
          className={`input-base cursor-pointer appearance-none pr-9 ${error ? 'border-danger-solid' : ''}`}
          {...props}
        >
          {placeholder && <option value="">{placeholder}</option>}
          {options.map((option) => {
            const value = typeof option === 'string' ? option : option.value
            const labelText = typeof option === 'string' ? option : option.label
            return (
              <option key={value} value={value}>
                {labelText}
              </option>
            )
          })}
          {children}
        </select>
        <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" />
      </div>
      {error ? <p className="mt-1 text-xs text-danger-text">{error}</p> : hint ? <p className="mt-1 text-xs leading-relaxed text-ink-500">{hint}</p> : null}
    </div>
  )
})

export default Select
