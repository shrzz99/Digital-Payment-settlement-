import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { AXIS_STYLE, ChartEmpty, COLORS, CustomTooltip } from './theme'
import { formatCurrency } from '../../utils/format'

export default function SettlementTrendChart({ data = [] }) {
  if (!data.length) return <ChartEmpty message="No settled payments in the selected date range." />

  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart data={data} margin={{ top: 16, right: 18, left: 0, bottom: 8 }} barSize={24}>
        <CartesianGrid vertical={false} stroke="#E9EEF5" strokeDasharray="3 6" />
        <XAxis
          dataKey="month"
          axisLine={false}
          tickLine={false}
          tick={AXIS_STYLE}
          tickMargin={10}
          interval="preserveStartEnd"
          minTickGap={14}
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
        <Tooltip content={<CustomTooltip formatter={(value) => formatCurrency(value)} />} cursor={{ fill: '#F1F5F9' }} />
        <Bar dataKey="net" name="Net settled" fill={COLORS.navy} radius={[5, 5, 0, 0]} animationDuration={700} />
      </BarChart>
    </ResponsiveContainer>
  )
}
