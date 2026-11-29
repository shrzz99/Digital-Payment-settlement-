import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { AXIS_STYLE, ChartEmpty, COLORS, CustomTooltip } from './theme'
import { formatCurrency } from '../../utils/format'

export default function VolumeAreaChart({ data = [] }) {
  if (!data.length) return <ChartEmpty message="No captured payments in the selected date range." />

  return (
    <ResponsiveContainer width="100%" height="100%">
      <AreaChart data={data} margin={{ top: 16, right: 18, left: 0, bottom: 8 }}>
        <defs>
          <linearGradient id="volumeFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={COLORS.accent} stopOpacity={0.18} />
            <stop offset="100%" stopColor={COLORS.accent} stopOpacity={0.01} />
          </linearGradient>
        </defs>
        <CartesianGrid vertical={false} stroke="#E9EEF5" strokeDasharray="3 6" />
        <XAxis
          dataKey="month"
          axisLine={false}
          tickLine={false}
          tick={AXIS_STYLE}
          tickMargin={10}
          interval={0}
          padding={{ left: 12, right: 12 }}
        />
        <YAxis
          axisLine={false}
          tickLine={false}
          tick={AXIS_STYLE}
          tickMargin={8}
          tickFormatter={(value) => formatCurrency(value, { compact: true })}
          width={68}
        />
        <Tooltip
          content={<CustomTooltip formatter={(value) => formatCurrency(value)} />}
          cursor={{ stroke: '#CBD5E1', strokeDasharray: '4 4' }}
        />
        <Area
          type="monotone"
          dataKey="volume"
          name="Payment volume"
          stroke={COLORS.accent}
          strokeWidth={2.5}
          fill="url(#volumeFill)"
          activeDot={{ r: 4, strokeWidth: 2, stroke: '#fff' }}
          animationDuration={700}
        />
      </AreaChart>
    </ResponsiveContainer>
  )
}
