export const COLORS = {
  accent: '#2563EB',
  navy: '#0F1E33',
  success: '#10B981',
  warning: '#F59E0B',
  danger: '#EF4444',
  info: '#60A5FA',
  slate: '#94A3B8',
}

export const STATUS_COLORS = {
  Matched: COLORS.success,
  'Partially Matched': COLORS.warning,
  Unmatched: COLORS.danger,
  'Missing Settlement': '#F97316',
  Pending: COLORS.slate,
  Duplicate: '#8B5CF6',
  'Amount Mismatch': '#E11D48',
  'Refund Mismatch': '#0EA5E9',
}

export function CustomTooltip({ active, payload, label, formatter }) {
  if (!active || !payload?.length) return null
  return (
    <div className="max-w-[220px] rounded-xl border border-line bg-white px-3 py-2.5 shadow-lift">
      {label && <p className="mb-1.5 truncate text-xs font-semibold text-ink-900" title={label}>{label}</p>}
      {payload.map((entry) => (
        <div key={entry.dataKey || entry.name} className="flex items-center justify-between gap-3 text-xs">
          <span className="flex min-w-0 items-center gap-1.5 text-ink-600">
            <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: entry.color || entry.fill }} />
            <span className="truncate">{entry.name}</span>
          </span>
          <span className="shrink-0 font-semibold text-ink-900 tabular-nums">
            {formatter ? formatter(entry.value) : Number(entry.value).toLocaleString('en-IN')}
          </span>
        </div>
      ))}
    </div>
  )
}

export const AXIS_STYLE = { fontSize: 11, fill: '#94A3B8' }

export function ChartEmpty({ message = 'No data available for the selected filters.' }) {
  return (
    <div className="flex h-full min-h-[160px] w-full flex-col items-center justify-center gap-2 px-4 text-center">
      <div className="rounded-full bg-slate-100 px-3 py-1 text-[11px] font-semibold uppercase tracking-wide text-ink-400">
        No data
      </div>
      <p className="max-w-[280px] text-xs leading-relaxed text-ink-500">{message}</p>
    </div>
  )
}
