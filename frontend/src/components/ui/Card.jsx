export function Card({ className = '', children, ...props }) {
  return (
    <section className={`card ${className}`} {...props}>
      {children}
    </section>
  )
}

export function CardHeader({ title, description, action, className = '' }) {
  return (
    <div className={`flex items-start justify-between gap-4 border-b border-line px-5 py-4 ${className}`}>
      <div className="min-w-0">
        <h3 className="text-sm font-semibold tracking-tight text-ink-900">{title}</h3>
        {description && <p className="mt-1 text-xs text-ink-500">{description}</p>}
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  )
}

export function CardBody({ className = '', children }) {
  return <div className={`px-5 py-5 ${className}`}>{children}</div>
}
