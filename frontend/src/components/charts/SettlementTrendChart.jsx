import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { AXIS_STYLE, COLORS, CustomTooltip } from './theme'
import { formatCurrency } from '../../utils/format'

export default function SettlementTrendChart({ data = [] }) {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart data={data} margin={{ top: 8, right: 12, left: 0, bottom: 0 }} barSize={22}>
        <CartesianGrid vertical={false} stroke="#EDF1F6" />
        <XAxis dataKey="month" axisLine={false} tickLine={false} tick={AXIS_STYLE} dy={8} interval="preserveStartEnd" minTickGap={14} />
        <YAxis
          axisLine={false}
          tickLine={false}
          tick={AXIS_STYLE}
          tickFormatter={(value) => formatCurrency(value, { compact: true })}
          width={62}
        />
        <Tooltip content={<CustomTooltip formatter={(value) => formatCurrency(value)} />} cursor={{ fill: '#F1F5F9' }} />
        <Bar dataKey="net" name="Net settled" fill={COLORS.navy} radius={[5, 5, 0, 0]} animationDuration={700} />
      </BarChart>
    </ResponsiveContainer>
  )
}
