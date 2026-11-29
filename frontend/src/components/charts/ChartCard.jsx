import { Skeleton } from '../ui/Skeleton'

export default function ChartCard({ title, description, action, children, loading, unavailable = false, minHeight = 'min-h-[340px]' }) {
  return (
    <div className="card flex h-full flex-col overflow-hidden">
      <div className="flex shrink-0 items-start justify-between gap-3 border-b border-line px-4 py-4">
        <div className="min-w-0">
          <h3 className="text-sm font-semibold text-ink-900">{title}</h3>
          {description && <p className="mt-1 text-xs leading-relaxed text-ink-500">{description}</p>}
        </div>
        {action && <div className="shrink-0">{action}</div>}
      </div>
      <div className="flex min-w-0 flex-1 flex-col px-4 pb-4 pt-4">
        <div className={`min-w-0 w-full flex-1 ${minHeight}`}>
          {unavailable ? (
            <div role="alert" className="flex h-full w-full items-center justify-center px-4 text-center text-xs text-ink-500">
              Data unavailable — see the error message above.
            </div>
          ) : loading ? (
            <Skeleton className="h-full w-full" />
          ) : (
            children
          )}
        </div>
      </div>
    </div>
  )
}
