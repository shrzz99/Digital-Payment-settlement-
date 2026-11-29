import { statusMeta, TONE_CLASSES, TONE_DOTS } from '../../utils/status'

export function Badge({ tone = 'neutral', children, className = '', dot = false }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold leading-none ring-1 ring-inset ${TONE_CLASSES[tone] || TONE_CLASSES.neutral} ${className}`}
    >
      {dot && <span className={`h-1.5 w-1.5 rounded-full ${TONE_DOTS[tone] || TONE_DOTS.neutral}`} />}
      {children}
    </span>
  )
}

export function StatusBadge({ status, dot = true, className = '' }) {
  const meta = statusMeta(status)
  return (
    <Badge tone={meta.tone} dot={dot} className={className}>
      {meta.label}
    </Badge>
  )
}
