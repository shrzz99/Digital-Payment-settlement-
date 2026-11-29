import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts'
import { COLORS, CustomTooltip, STATUS_COLORS } from './theme'
import { formatNumber } from '../../utils/format'

const FALLBACK_COLORS = [COLORS.success, COLORS.warning, COLORS.danger, COLORS.info, COLORS.slate, '#8B5CF6']

export default function StatusDonut({ data = [], compact = false }) {
  const total = data.reduce((sum, item) => sum + Number(item.value || 0), 0)
  const slices = data.length ? data : [{ name: 'No data', value: 1 }]

  return (
    <div className="flex h-full w-full min-w-0 items-center justify-center gap-2.5">
      <div
        className={`aspect-square shrink-0 ${compact ? 'w-[104px] sm:w-[148px]' : 'w-[124px] sm:w-[176px]'}`}
      >
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={slices}
              dataKey="value"
              nameKey="name"
              cx="50%"
              cy="50%"
              innerRadius="58%"
              outerRadius="82%"
              paddingAngle={data.length > 1 ? 2 : 0}
              stroke="none"
              animationDuration={700}
            >
              {slices.map((item, index) => (
                <Cell key={item.name} fill={STATUS_COLORS[item.name] || FALLBACK_COLORS[index % FALLBACK_COLORS.length]} />
              ))}
            </Pie>
            <Tooltip content={<CustomTooltip formatter={(value) => formatNumber(value)} />} />
          </PieChart>
        </ResponsiveContainer>
      </div>
      <div className="grid min-w-0 flex-1 gap-1.5">
        {data.length ? (
          data.map((item, index) => (
            <div key={item.name} className="flex min-w-0 items-center justify-between gap-2 text-xs">
              <span className="flex min-w-0 items-center gap-2 text-ink-600">
                <span
                  className="h-2 w-2 shrink-0 rounded-full"
                  style={{ background: STATUS_COLORS[item.name] || FALLBACK_COLORS[index % FALLBACK_COLORS.length] }}
                />
                <span className="truncate" title={item.name}>{item.name}</span>
              </span>
              <span className="shrink-0 font-semibold text-ink-900 tabular-nums">{formatNumber(item.value)}</span>
            </div>
          ))
        ) : (
          <p className="text-xs leading-relaxed text-ink-500">Run reconciliation to see the distribution.</p>
        )}
        {data.length > 0 && (
          <div className="mt-0.5 flex items-center justify-between gap-2 border-t border-line pt-1.5 text-xs">
            <span className="text-ink-600">Total records</span>
            <span className="shrink-0 font-semibold text-ink-900 tabular-nums">{formatNumber(total)}</span>
          </div>
        )}
      </div>
    </div>
  )
}
