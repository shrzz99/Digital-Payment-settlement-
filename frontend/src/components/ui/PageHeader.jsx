export default function PageHeader({ title, description, eyebrow, actions, children }) {
  return (
    <div className="mb-6">
      {eyebrow && <p className="mb-1 text-[11px] font-semibold uppercase tracking-[0.14em] text-accent-600">{eyebrow}</p>}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <h1 className="text-[22px] font-semibold tracking-[-0.02em] text-ink-900 sm:text-2xl">{title}</h1>
          {description && <p className="mt-1 max-w-2xl text-sm leading-relaxed text-ink-500">{description}</p>}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </div>
      {children}
    </div>
  )
}
