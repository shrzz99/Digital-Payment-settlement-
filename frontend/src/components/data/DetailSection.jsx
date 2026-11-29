export default function DetailSection({ title, description, children, className = '' }) {
  return (
    <div className={`rounded-xl border border-line bg-slate-50/50 p-4 ${className}`}>
      {(title || description) && (
        <div className="mb-4">
          <h4 className="text-xs font-semibold uppercase tracking-wide text-ink-700">{title}</h4>
          {description && <p className="mt-1 text-xs text-ink-500">{description}</p>}
        </div>
      )}
      {children}
    </div>
  )
}
