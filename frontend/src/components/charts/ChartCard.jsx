import { Skeleton } from '../ui/Skeleton'

export default function ChartCard({ title, description, action, children, loading, minHeight = 'min-h-[224px]' }) {
  return (
    <div className="card flex h-full flex-col overflow-hidden">
      <div className="flex shrink-0 items-start justify-between gap-3 border-b border-line px-5 py-4">
        <div className="min-w-0">
          <h3 className="text-sm font-semibold text-ink-900">{title}</h3>
          {description && <p className="mt-1 text-xs leading-relaxed text-ink-500">{description}</p>}
        </div>
        {action && <div className="shrink-0">{action}</div>}
      </div>
      <div className="flex min-w-0 flex-1 flex-col px-3 pb-3 pt-4">
        <div className={`min-w-0 w-full flex-1 ${minHeight}`}>
          {loading ? <Skeleton className="h-full w-full" /> : children}
        </div>
      </div>
    </div>
  )
}
