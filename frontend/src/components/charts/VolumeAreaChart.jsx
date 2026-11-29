import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { AXIS_STYLE, COLORS, CustomTooltip } from './theme'
import { formatCurrency } from '../../utils/format'

export default function VolumeAreaChart({ data = [] }) {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <AreaChart data={data} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
        <defs>
          <linearGradient id="volumeFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={COLORS.accent} stopOpacity={0.16} />
            <stop offset="100%" stopColor={COLORS.accent} stopOpacity={0.01} />
          </linearGradient>
        </defs>
        <CartesianGrid vertical={false} stroke="#EDF1F6" />
        <XAxis dataKey="month" axisLine={false} tickLine={false} tick={AXIS_STYLE} dy={8} interval="preserveStartEnd" minTickGap={14} />
        <YAxis
          axisLine={false}
          tickLine={false}
          tick={AXIS_STYLE}
          tickFormatter={(value) => formatCurrency(value, { compact: true })}
          width={62}
        />
        <Tooltip content={<CustomTooltip formatter={(value) => formatCurrency(value)} />} cursor={{ stroke: '#CBD5E1', strokeDasharray: '4 4' }} />
        <Area
          type="monotone"
          dataKey="volume"
          name="Payment volume"
          stroke={COLORS.accent}
          strokeWidth={2.25}
          fill="url(#volumeFill)"
          activeDot={{ r: 4, strokeWidth: 2, stroke: '#fff' }}
          animationDuration={700}
        />
      </AreaChart>
    </ResponsiveContainer>
  )
}
