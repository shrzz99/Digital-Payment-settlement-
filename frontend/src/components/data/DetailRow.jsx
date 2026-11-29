export default function DetailRow({ label, value, mono = false, className = '' }) {
  return (
    <div className={`min-w-0 ${className}`}>
      <p className="text-[11px] font-semibold uppercase tracking-wide text-ink-500">{label}</p>
      <div className={`mt-1.5 break-words text-sm text-ink-900 ${mono ? 'font-mono text-xs' : ''}`}>{value ?? '—'}</div>
    </div>
  )
}
