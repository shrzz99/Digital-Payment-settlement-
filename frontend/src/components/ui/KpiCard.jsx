import { motion } from 'framer-motion'
import useAnimatedNumber from '../../hooks/useAnimatedNumber'

const ICON_TONES = {
  navy: 'bg-navy-900/5 text-navy-800',
  accent: 'bg-accent-50 text-accent-600',
  success: 'bg-success-bg text-success-text',
  warning: 'bg-warning-bg text-warning-text',
  danger: 'bg-danger-bg text-danger-text',
}

export default function KpiCard({ label, value, icon: Icon, tone = 'accent', format, helper, loading = false, unavailable = false, index = 0 }) {
  const animated = useAnimatedNumber(loading || unavailable ? 0 : value)
  const display = unavailable ? '—' : format ? format(animated) : Math.round(animated).toLocaleString('en-IN')

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35, delay: Math.min(index * 0.045, 0.25) }}
      className="card flex h-full flex-col justify-between p-5 transition-shadow duration-200 hover:shadow-lift"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate text-xs font-medium text-ink-500">{label}</p>
          {loading ? (
            <div className="skeleton mt-3 h-8 w-28" />
          ) : (
            <p className="mt-2.5 text-[26px] font-semibold leading-none tracking-[-0.03em] text-ink-900 tabular-nums">
              {display}
            </p>
          )}
          <p className="mt-2.5 min-h-[16px] truncate text-[11px] text-ink-500" title={helper}>
            {unavailable ? 'Unavailable' : helper || ''}
          </p>
        </div>
        {Icon && (
          <div className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${ICON_TONES[tone] || ICON_TONES.accent}`}>
            <Icon className="h-[18px] w-[18px]" strokeWidth={1.9} />
          </div>
        )}
      </div>
    </motion.div>
  )
}
