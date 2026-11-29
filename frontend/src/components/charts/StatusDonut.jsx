import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts'
import { ChartEmpty, COLORS, CustomTooltip, STATUS_COLORS } from './theme'
import { formatNumber } from '../../utils/format'

const FALLBACK_COLORS = [COLORS.success, COLORS.warning, COLORS.danger, COLORS.info, COLORS.slate, '#8B5CF6']

export default function StatusDonut({ data = [], compact = false }) {
  if (!data.length) return <ChartEmpty message="No status records in the selected range." />
  const total = data.reduce((sum, item) => sum + Number(item.value || 0), 0)
  const slices = data

  return (
    <div className="flex h-full w-full min-w-0 items-center justify-center gap-4">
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
      <div className="grid min-w-0 flex-1 gap-2.5">
        {data.map((item, index) => (
          <div key={item.name} className="flex min-w-0 items-start justify-between gap-3 text-xs leading-tight">
            <span className="flex min-w-0 items-start gap-2 text-ink-600">
              <span
                className="mt-1 h-2 w-2 shrink-0 rounded-full"
                style={{ background: STATUS_COLORS[item.name] || FALLBACK_COLORS[index % FALLBACK_COLORS.length] }}
              />
              <span className="break-words">{item.name}</span>
            </span>
            <span className="shrink-0 font-semibold text-ink-900 tabular-nums">{formatNumber(item.value)}</span>
          </div>
        ))}
        <div className="mt-1 flex items-center justify-between gap-3 border-t border-line pt-2 text-xs">
          <span className="text-ink-600">Total records</span>
          <span className="font-semibold text-ink-900 tabular-nums">{formatNumber(total)}</span>
        </div>
      </div>
    </div>
  )
}
