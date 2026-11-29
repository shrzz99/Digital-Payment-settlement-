import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  LabelList,
  Legend,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { AXIS_STYLE, ChartEmpty, COLORS, STATUS_COLORS } from './theme'
import { formatCurrency, formatNumber, formatPercent } from '../../utils/format'

const TOOLTIP_CLASS = 'max-w-[260px] rounded-xl border border-line bg-white px-3 py-2.5 shadow-lift'
const LEGEND_STYLE = { fontSize: 11, color: '#475569', paddingTop: 8 }
const GRID = '#E9EEF5'
const CURSOR = { fill: '#F1F5F9' }

export function friendlyLabel(value) {
  return String(value || '')
    .replaceAll('_', ' ')
    .toLowerCase()
    .replace(/^./, (character) => character.toUpperCase())
}

function firstPayload(state) {
  return state?.activePayload?.[0]?.payload || null
}

function TooltipRow({ name, value, color }) {
  return (
    <div className="flex items-center justify-between gap-3 text-xs">
      <span className="flex min-w-0 items-center gap-1.5 text-ink-600">
        {color && <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: color }} />}
        <span className="truncate">{name}</span>
      </span>
      <span className="shrink-0 font-semibold tabular-nums text-ink-900">{value}</span>
    </div>
  )
}

function SettlementTooltip({ active, payload, label }) {
  if (!active || !payload?.length) return null
  const row = payload[0].payload
  return (
    <div className={TOOLTIP_CLASS}>
      <p className="mb-1.5 truncate text-xs font-semibold text-ink-900">{label}</p>
      <div className="space-y-1">
        <TooltipRow name="Expected" value={formatCurrency(row.expected)} color={COLORS.navy} />
        <TooltipRow name="Received" value={formatCurrency(row.received)} color={COLORS.success} />
        <TooltipRow name="Difference" value={formatCurrency(row.difference)} color={COLORS.warning} />
        <TooltipRow name="Shortfall" value={formatPercent(row.shortfall_pct, 2)} />
        <TooltipRow name="Transactions" value={formatNumber(row.transactions)} />
      </div>
    </div>
  )
}

export function ExpectedReceivedChart({ data = [], onSelect, selectedPeriod }) {
  if (!data.length) return <ChartEmpty message="No reconciled settlement periods in the selected range." />
  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart
        data={data}
        margin={{ top: 8, right: 12, left: 0, bottom: 0 }}
        barSize={18}
        onClick={(state) => {
          const row = firstPayload(state)
          if (row && onSelect) onSelect(row.period)
        }}
      >
        <CartesianGrid vertical={false} stroke={GRID} />
        <XAxis dataKey="label" axisLine={false} tickLine={false} tick={AXIS_STYLE} dy={8} minTickGap={12} />
        <YAxis
          axisLine={false}
          tickLine={false}
          tick={AXIS_STYLE}
          tickFormatter={(value) => formatCurrency(value, { compact: true })}
          width={62}
        />
        <Tooltip content={<SettlementTooltip />} cursor={CURSOR} />
        <Legend verticalAlign="top" iconType="circle" wrapperStyle={LEGEND_STYLE} />
        <Bar dataKey="expected" name="Expected" fill={COLORS.navy} radius={[4, 4, 0, 0]} animationDuration={700}>
          {data.map((item) => (
            <Cell
              key={`expected-${item.period}`}
              fill={selectedPeriod === item.period ? COLORS.accent : COLORS.navy}
              cursor={onSelect ? 'pointer' : 'default'}
            />
          ))}
        </Bar>
        <Bar dataKey="received" name="Received" fill={COLORS.success} radius={[4, 4, 0, 0]} animationDuration={700}>
          {data.map((item) => (
            <Cell
              key={`received-${item.period}`}
              fill={selectedPeriod === item.period ? '#059669' : COLORS.success}
              cursor={onSelect ? 'pointer' : 'default'}
            />
          ))}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  )
}

function GatewayTooltip({ active, payload }) {
  if (!active || !payload?.length) return null
  const row = payload[0].payload
  return (
    <div className={TOOLTIP_CLASS}>
      <p className="mb-1.5 truncate text-xs font-semibold text-ink-900">{row.gateway}</p>
      <div className="space-y-1">
        <TooltipRow name="Volume" value={formatCurrency(row.volume)} color={COLORS.navy} />
        <TooltipRow name="Refunds" value={formatCurrency(row.refund_amount)} color={COLORS.warning} />
        <TooltipRow name="Transactions" value={formatNumber(row.transactions)} />
        <TooltipRow name="Successful" value={formatNumber(row.successful)} color={COLORS.success} />
        <TooltipRow name="Failed" value={formatNumber(row.failed)} color={COLORS.danger} />
        <TooltipRow name="Reconciliation rate" value={formatPercent(row.reconciliation_rate)} color={COLORS.accent} />
        <TooltipRow name="Discrepancies" value={formatNumber(row.discrepancy_count)} />
      </div>
    </div>
  )
}

export function GatewayPerformanceChart({ data = [], onSelect, selectedGateway }) {
  if (!data.length) return <ChartEmpty message="No gateway activity in the selected range." />
  return (
    <div className="flex h-full min-w-0 flex-col gap-3">
      <div className="min-h-[150px] flex-1">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart
            data={data}
            layout="vertical"
            margin={{ top: 4, right: 12, left: 0, bottom: 0 }}
            barSize={12}
            onClick={(state) => {
              const row = firstPayload(state)
              if (row && onSelect) onSelect(row.gateway)
            }}
          >
            <CartesianGrid horizontal={false} stroke={GRID} />
            <XAxis
              type="number"
              axisLine={false}
              tickLine={false}
              tick={AXIS_STYLE}
              tickFormatter={(value) => formatCurrency(value, { compact: true })}
            />
            <YAxis type="category" dataKey="gateway" axisLine={false} tickLine={false} tick={AXIS_STYLE} width={76} />
            <Tooltip content={<GatewayTooltip />} cursor={CURSOR} />
            <Legend verticalAlign="top" iconType="circle" wrapperStyle={LEGEND_STYLE} />
            <Bar dataKey="volume" name="Captured volume" radius={[0, 4, 4, 0]}>
              {data.map((item) => (
                <Cell
                  key={`volume-${item.gateway}`}
                  fill={selectedGateway === item.gateway ? COLORS.accent : COLORS.navy}
                  cursor={onSelect ? 'pointer' : 'default'}
                />
              ))}
            </Bar>
            <Bar dataKey="refund_amount" name="Completed refunds" fill={COLORS.warning} radius={[0, 4, 4, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </div>
      <div className="max-h-[104px] overflow-y-auto rounded-lg border border-line">
        {data.map((row) => (
          <button
            key={row.gateway}
            type="button"
            onClick={() => onSelect?.(row.gateway)}
            className={`focus-ring flex w-full items-center justify-between gap-3 border-b border-line/70 px-3 py-2 text-left text-[11px] last:border-b-0 transition hover:bg-slate-50 ${
              selectedGateway === row.gateway ? 'bg-accent-50 text-accent-700' : 'text-ink-600'
            }`}
          >
            <span className="font-semibold">{row.gateway}</span>
            <span className="flex flex-wrap items-center justify-end gap-x-3 gap-y-0.5 tabular-nums">
              <span>{formatNumber(row.transactions)} txns</span>
              <span className="text-success-text">{formatNumber(row.successful)} ok</span>
              <span className="text-danger-text">{formatNumber(row.failed)} failed</span>
              <span className="font-semibold text-ink-900">{formatPercent(row.reconciliation_rate)}</span>
            </span>
          </button>
        ))}
      </div>
    </div>
  )
}

function DiscrepancyTooltip({ active, payload, metric }) {
  if (!active || !payload?.length) return null
  const row = payload[0].payload
  return (
    <div className={TOOLTIP_CLASS}>
      <p className="mb-1.5 truncate text-xs font-semibold text-ink-900">{friendlyLabel(row.category)}</p>
      <div className="space-y-1">
        <TooltipRow
          name={metric === 'exposure' ? 'Financial exposure' : 'Records'}
          value={metric === 'exposure' ? formatCurrency(row.exposure) : formatNumber(row.count)}
          color={metric === 'exposure' ? COLORS.danger : COLORS.warning}
        />
        <TooltipRow name="Unique transactions" value={formatNumber(row.unique_transactions)} />
        <TooltipRow name="Open" value={formatNumber(row.open_count)} />
        <TooltipRow name="Resolved / ignored" value={formatNumber(row.resolved_count)} />
      </div>
    </div>
  )
}

export function DiscrepancyCategoryChart({ data = [], metric = 'count', onSelect, selectedCategory }) {
  if (!data.length) return <ChartEmpty message="No discrepancy categories in the selected range." />
  const rows = data.map((item) => ({
    ...item,
    name: friendlyLabel(item.category),
    value: metric === 'exposure' ? item.exposure : item.count,
  }))
  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart
        data={rows}
        layout="vertical"
        margin={{ top: 8, right: 16, left: 0, bottom: 0 }}
        barSize={14}
        onClick={(state) => {
          const row = firstPayload(state)
          if (row && onSelect) onSelect(row.category)
        }}
      >
        <CartesianGrid horizontal={false} stroke={GRID} />
        <XAxis
          type="number"
          axisLine={false}
          tickLine={false}
          tick={AXIS_STYLE}
          tickFormatter={(value) => (metric === 'exposure' ? formatCurrency(value, { compact: true }) : formatNumber(value))}
        />
        <YAxis type="category" dataKey="name" axisLine={false} tickLine={false} tick={AXIS_STYLE} width={138} />
        <Tooltip content={<DiscrepancyTooltip metric={metric} />} cursor={CURSOR} />
        <Bar
          dataKey="value"
          name={metric === 'exposure' ? 'Exposure' : 'Records'}
          fill={COLORS.warning}
          radius={[0, 4, 4, 0]}
          animationDuration={700}
        >
          {rows.map((row) => (
            <Cell
              key={`category-${row.category}`}
              fill={selectedCategory === row.category ? COLORS.accent : metric === 'exposure' ? COLORS.danger : COLORS.warning}
              cursor={onSelect ? 'pointer' : 'default'}
            />
          ))}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  )
}

function TrendTooltip({ active, payload, label, metric }) {
  if (!active || !payload?.length) return null
  const row = payload[0].payload
  return (
    <div className={TOOLTIP_CLASS}>
      <p className="mb-1.5 truncate text-xs font-semibold text-ink-900">{label}</p>
      <div className="space-y-1">
        {metric === 'rate' ? (
          <>
            <TooltipRow name="Reconciliation rate" value={formatPercent(row.reconciliation_rate, 2)} color={COLORS.accent} />
            <TooltipRow name="Matched / processed" value={`${formatNumber(row.matched)} / ${formatNumber(row.processed)}`} />
          </>
        ) : (
          <>
            <TooltipRow name="Matched" value={formatNumber(row.matched)} color={COLORS.success} />
            <TooltipRow name="Partially matched" value={formatNumber(row.partially_matched)} color={COLORS.warning} />
            <TooltipRow name="Unmatched" value={formatNumber(row.unmatched)} color={COLORS.danger} />
            <TooltipRow name="Processed" value={formatNumber(row.processed)} color={COLORS.slate} />
          </>
        )}
      </div>
    </div>
  )
}

export function ReconciliationTrendChart({ data = [], metric = 'volume', onSelect }) {
  if (!data.length) return <ChartEmpty message="No reconciliation periods in the selected range." />

  const handleClick = (state) => {
    const row = firstPayload(state)
    if (row && onSelect) onSelect(row.period)
  }
  const xAxis = (
    <XAxis
      dataKey="label"
      axisLine={false}
      tickLine={false}
      tick={AXIS_STYLE}
      tickMargin={10}
      interval="preserveStartEnd"
      minTickGap={16}
      padding={{ left: 12, right: 12 }}
    />
  )

  if (metric === 'rate') {
    return (
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 16, right: 18, left: 0, bottom: 8 }} onClick={handleClick}>
          <defs>
            <linearGradient id="trendRateFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={COLORS.accent} stopOpacity={0.2} />
              <stop offset="100%" stopColor={COLORS.accent} stopOpacity={0.01} />
            </linearGradient>
          </defs>
          <CartesianGrid vertical={false} stroke={GRID} strokeDasharray="3 6" />
          {xAxis}
          <YAxis
            domain={[0, 100]}
            axisLine={false}
            tickLine={false}
            tick={AXIS_STYLE}
            tickMargin={8}
            tickFormatter={(value) => `${value}%`}
            width={48}
          />
          <Tooltip content={<TrendTooltip metric="rate" />} cursor={{ stroke: '#CBD5E1', strokeDasharray: '4 4' }} />
          <Area
            type="monotone"
            dataKey="reconciliation_rate"
            name="Reconciliation rate"
            stroke={COLORS.accent}
            strokeWidth={2.5}
            fill="url(#trendRateFill)"
            activeDot={{ r: 4, strokeWidth: 2, stroke: '#fff' }}
            animationDuration={700}
          />
        </AreaChart>
      </ResponsiveContainer>
    )
  }

  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart data={data} margin={{ top: 16, right: 18, left: 0, bottom: 8 }} onClick={handleClick} barSize={22}>
        <CartesianGrid vertical={false} stroke={GRID} strokeDasharray="3 6" />
        {xAxis}
        <YAxis axisLine={false} tickLine={false} tick={AXIS_STYLE} tickMargin={8} width={44} allowDecimals={false} />
        <Tooltip content={<TrendTooltip metric="volume" />} cursor={CURSOR} />
        <Legend verticalAlign="top" iconType="circle" wrapperStyle={LEGEND_STYLE} />
        <Bar dataKey="matched" name="Matched" stackId="outcome" fill={COLORS.success} animationDuration={700} />
        <Bar dataKey="partially_matched" name="Partially matched" stackId="outcome" fill={COLORS.warning} animationDuration={700} />
        <Bar dataKey="unmatched" name="Unmatched" stackId="outcome" fill={COLORS.danger} radius={[4, 4, 0, 0]} animationDuration={700} />
      </BarChart>
    </ResponsiveContainer>
  )
}

function OutcomeTooltip({ active, payload }) {
  if (!active || !payload?.length) return null
  const row = payload[0].payload
  return (
    <div className={TOOLTIP_CLASS}>
      <p className="mb-1.5 text-xs font-semibold text-ink-900">{row.name}</p>
      <TooltipRow name="Records" value={formatNumber(row.value)} color={payload[0].fill || COLORS.accent} />
    </div>
  )
}

export function OutcomeDistributionChart({ data = [] }) {
  if (!data.length) return <ChartEmpty message="No reconciliation outcomes in the selected range." />
  const rows = [...data].sort((left, right) => Number(right.value || 0) - Number(left.value || 0))

  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart data={rows} layout="vertical" margin={{ top: 12, right: 46, left: 0, bottom: 4 }} barSize={18}>
        <CartesianGrid horizontal={false} stroke={GRID} strokeDasharray="3 6" />
        <XAxis
          type="number"
          axisLine={false}
          tickLine={false}
          tick={AXIS_STYLE}
          tickMargin={8}
          allowDecimals={false}
          tickFormatter={(value) => formatNumber(value)}
        />
        <YAxis type="category" dataKey="name" axisLine={false} tickLine={false} tick={AXIS_STYLE} tickMargin={8} width={150} />
        <Tooltip content={<OutcomeTooltip />} cursor={CURSOR} />
        <Bar dataKey="value" name="Records" radius={[0, 4, 4, 0]} animationDuration={700}>
          {rows.map((row) => (
            <Cell key={row.name} fill={STATUS_COLORS[row.name] || COLORS.accent} />
          ))}
          <LabelList
            dataKey="value"
            position="right"
            formatter={(value) => formatNumber(value)}
            style={{ fontSize: 11, fill: '#475569', fontWeight: 600 }}
          />
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  )
}

function RunTooltip({ active, payload }) {
  if (!active || !payload?.length) return null
  const row = payload[0].payload
  return (
    <div className={TOOLTIP_CLASS}>
      <p className="mb-1.5 font-mono text-xs font-semibold text-ink-900">{row.run_id}</p>
      <div className="space-y-1">
        <TooltipRow name="Processed" value={formatNumber(row.processed)} color={COLORS.slate} />
        <TooltipRow name="Matched" value={formatNumber(row.matched)} color={COLORS.success} />
        <TooltipRow name="Reconciliation rate" value={formatPercent(row.reconciliation_rate)} color={COLORS.accent} />
        <TooltipRow name="Expected" value={formatCurrency(row.expected)} color={COLORS.navy} />
        <TooltipRow name="Received" value={formatCurrency(row.received)} color={COLORS.success} />
        <TooltipRow name="Discrepancy" value={formatCurrency(row.discrepancy)} color={COLORS.danger} />
      </div>
    </div>
  )
}

export function RunComparisonChart({ data = [], onSelect, selectedRun }) {
  if (!data.length) return <ChartEmpty message="No reconciliation runs available to compare." />
  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart
        data={data.slice(0, 8).reverse()}
        margin={{ top: 8, right: 12, left: 0, bottom: 0 }}
        barSize={14}
        onClick={(state) => {
          const row = firstPayload(state)
          if (row && onSelect) onSelect(row.run_id)
        }}
      >
        <CartesianGrid vertical={false} stroke={GRID} />
        <XAxis dataKey="run_id" axisLine={false} tickLine={false} tick={AXIS_STYLE} dy={8} interval="preserveStartEnd" minTickGap={20} />
        <YAxis axisLine={false} tickLine={false} tick={AXIS_STYLE} width={34} allowDecimals={false} />
        <Tooltip content={<RunTooltip />} cursor={CURSOR} />
        <Legend verticalAlign="top" iconType="circle" wrapperStyle={LEGEND_STYLE} />
        <Bar dataKey="matched" name="Matched" fill={COLORS.success}>
          {data.slice(0, 8).reverse().map((row) => (
            <Cell
              key={`run-${row.run_id}`}
              fill={selectedRun === row.run_id ? COLORS.accent : COLORS.success}
              cursor={onSelect ? 'pointer' : 'default'}
            />
          ))}
        </Bar>
        <Bar dataKey="discrepancy" name="Discrepancy value" fill={COLORS.danger} />
      </BarChart>
    </ResponsiveContainer>
  )
}

function RefundTooltip({ active, payload, label }) {
  if (!active || !payload?.length) return null
  const row = payload[0].payload
  return (
    <div className={TOOLTIP_CLASS}>
      <p className="mb-1.5 truncate text-xs font-semibold text-ink-900">{label}</p>
      <div className="space-y-1">
        <TooltipRow name="Completed amount" value={formatCurrency(row.amount)} color={COLORS.navy} />
        <TooltipRow name="Total refunds" value={formatNumber(row.count)} />
        <TooltipRow name="Completed" value={formatNumber(row.completed)} color={COLORS.success} />
        <TooltipRow name="Pending" value={formatNumber(row.pending)} color={COLORS.warning} />
        <TooltipRow name="Failed" value={formatNumber(row.failed)} color={COLORS.danger} />
      </div>
    </div>
  )
}

export function RefundAnalyticsChart({ data = [] }) {
  if (!data.length) return <ChartEmpty message="No refund records in the selected range." />
  return (
    <ResponsiveContainer width="100%" height="100%">
      <ComposedChart data={data} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
        <CartesianGrid vertical={false} stroke={GRID} />
        <XAxis dataKey="label" axisLine={false} tickLine={false} tick={AXIS_STYLE} dy={8} minTickGap={12} />
        <YAxis yAxisId="counts" axisLine={false} tickLine={false} tick={AXIS_STYLE} width={34} allowDecimals={false} />
        <YAxis
          yAxisId="amount"
          orientation="right"
          axisLine={false}
          tickLine={false}
          tick={AXIS_STYLE}
          width={62}
          tickFormatter={(value) => formatCurrency(value, { compact: true })}
        />
        <Tooltip content={<RefundTooltip />} cursor={CURSOR} />
        <Legend verticalAlign="top" iconType="circle" wrapperStyle={LEGEND_STYLE} />
        <Bar yAxisId="counts" dataKey="completed" name="Completed" stackId="status" fill={COLORS.success} />
        <Bar yAxisId="counts" dataKey="pending" name="Pending" stackId="status" fill={COLORS.warning} />
        <Bar yAxisId="counts" dataKey="failed" name="Failed" stackId="status" fill={COLORS.danger} />
        <Line
          yAxisId="amount"
          type="monotone"
          dataKey="amount"
          name="Completed amount"
          stroke={COLORS.navy}
          strokeWidth={2.25}
          activeDot={{ r: 4, strokeWidth: 2, stroke: '#fff' }}
        />
      </ComposedChart>
    </ResponsiveContainer>
  )
}
