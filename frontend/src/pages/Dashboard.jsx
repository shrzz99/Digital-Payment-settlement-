import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  AlertTriangle,
  ArrowRight,
  BadgeCheck,
  CalendarDays,
  CreditCard,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  WalletCards,
} from 'lucide-react'
import {
  DiscrepancyCategoryChart,
  ExpectedReceivedChart,
  GatewayPerformanceChart,
  OutcomeDistributionChart,
  ReconciliationTrendChart,
  RefundAnalyticsChart,
} from '../components/charts/AnalyticsCharts'
import ChartCard from '../components/charts/ChartCard'
import SettlementTrendChart from '../components/charts/SettlementTrendChart'
import StatusDonut from '../components/charts/StatusDonut'
import VolumeAreaChart from '../components/charts/VolumeAreaChart'
import { StatusBadge } from '../components/ui/Badge'
import Button from '../components/ui/Button'
import { Card, CardHeader } from '../components/ui/Card'
import Input from '../components/ui/Input'
import KpiCard from '../components/ui/KpiCard'
import PageHeader from '../components/ui/PageHeader'
import Select from '../components/ui/Select'
import { Skeleton } from '../components/ui/Skeleton'
import {
  fetchDashboardActivity,
  fetchDashboardCharts,
  fetchDashboardSummary,
  fetchGatewayPerformance,
  fetchSettlementAnalytics,
} from '../api/dashboard'
import { fetchDiscrepancyAnalytics, fetchReconciliationTrend } from '../api/reconciliation'
import { fetchRefundAnalytics } from '../api/refunds'
import { useToast } from '../context/ToastContext'
import { formatCurrency, formatDateTime, formatNumber, formatPercent, formatRelative } from '../utils/format'

const ACTIVITY_ICONS = {
  PAYMENT: CreditCard,
  SETTLEMENT: WalletCards,
  REFUND: RotateCcw,
}

const GRANULARITY_OPTIONS = [
  { value: 'day', label: 'Daily' },
  { value: 'week', label: 'Weekly' },
  { value: 'month', label: 'Monthly' },
]

function ActivityIcon({ type }) {
  const Icon = ACTIVITY_ICONS[type] || CreditCard
  return (
    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-ink-500">
      <Icon className="h-4 w-4" strokeWidth={1.9} />
    </span>
  )
}

function sum(rows, key) {
  return rows.reduce((total, row) => total + Number(row[key] || 0), 0)
}

function SectionLabel({ children, description }) {
  return (
    <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
      <h2 className="text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-400">{children}</h2>
      {description && <p className="text-[11px] text-ink-400">{description}</p>}
    </div>
  )
}

export default function Dashboard() {
  const navigate = useNavigate()
  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo] = useState('')
  const [gateway, setGateway] = useState('')
  const [granularity, setGranularity] = useState('month')
  const [discrepancyMetric, setDiscrepancyMetric] = useState('count')
  const [trendMetric, setTrendMetric] = useState('volume')
  const [selectedPeriod, setSelectedPeriod] = useState('')
  const [summary, setSummary] = useState(null)
  const [charts, setCharts] = useState(null)
  const [activity, setActivity] = useState(null)
  const [analytics, setAnalytics] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const requestId = useRef(0)
  const inFlight = useRef('')
  const toast = useToast()

  const load = useCallback(async () => {
    const params = {
      date_from: dateFrom ? `${dateFrom}T00:00:00` : undefined,
      date_to: dateTo ? `${dateTo}T23:59:59` : undefined,
    }
    const chartParams = { ...params, gateway: gateway || undefined }
    const analyticsParams = { ...chartParams, granularity }
    const key = JSON.stringify(analyticsParams)
    // StrictMode and rapid filter changes must not create duplicate in-flight loads.
    if (inFlight.current === key) return
    inFlight.current = key
    const currentId = ++requestId.current
    setLoading(true)
    setError('')
    try {
      const [summaryData, chartsData, activityData, settlementData, gatewayData, discrepancyData, trendData, refundData] =
        await Promise.all([
          fetchDashboardSummary(params),
          fetchDashboardCharts(chartParams),
          fetchDashboardActivity(params),
          fetchSettlementAnalytics(analyticsParams),
          fetchGatewayPerformance(analyticsParams),
          fetchDiscrepancyAnalytics(analyticsParams),
          fetchReconciliationTrend(analyticsParams),
          fetchRefundAnalytics(analyticsParams),
        ])
      if (currentId !== requestId.current) return
      setSummary(summaryData)
      setCharts(chartsData)
      setActivity(activityData)
      setAnalytics({
        settlement: settlementData,
        gateways: gatewayData,
        discrepancies: discrepancyData,
        trend: trendData,
        refunds: refundData,
      })
    } catch (requestError) {
      if (currentId !== requestId.current) return
      const message = requestError.normalizedMessage || 'Unable to load dashboard data.'
      setError(message)
      toast.error('Could not load the dashboard', message)
    } finally {
      if (currentId === requestId.current) {
        inFlight.current = ''
        setLoading(false)
      }
    }
  }, [dateFrom, dateTo, gateway, granularity, toast])

  useEffect(() => {
    load()
  }, [load])

  const gatewayRows = analytics?.gateways?.gateways || []
  const gatewayOptions = gatewayRows.map((item) => item.gateway)
  const trendPoints = analytics?.trend?.points || []
  const selectedPeriodRow = (analytics?.settlement?.points || []).find((item) => item.period === selectedPeriod)
  const processed = sum(trendPoints, 'processed')
  const matched = sum(trendPoints, 'matched')
  const pending = sum(gatewayRows, 'pending')
  const outcomeRows = charts?.reconciliation_status || []
  const outcomeTotal = sum(outcomeRows, 'value')
  const unavailable = !loading && (!summary || !analytics)

  const kpis = gateway
    ? {
        volume: sum(gatewayRows, 'volume'),
        matched,
        reconciliationRate: processed ? (matched / processed) * 100 : 0,
        unmatched: sum(trendPoints, 'unmatched'),
        discrepancy: analytics?.discrepancies?.total_exposure || 0,
        pending,
      }
    : {
        volume: summary?.total_transaction_volume ?? 0,
        matched: summary?.successfully_reconciled ?? 0,
        reconciliationRate: summary?.reconciliation_rate ?? 0,
        unmatched: summary?.unmatched_transactions ?? 0,
        discrepancy: summary?.total_discrepancy_amount ?? 0,
        pending: summary?.pending_settlements ?? 0,
      }

  return (
    <div>
      <PageHeader
        eyebrow="Financial operations"
        title="Overview"
        description="A live view of captures, settlements and exceptions computed from your latest reconciliation run."
        actions={
          <>
            <div className="flex min-w-0 items-center gap-2 rounded-lg border border-line bg-white px-2.5">
              <CalendarDays className="h-3.5 w-3.5 text-ink-400" />
              <Input
                type="date"
                aria-label="Dashboard start date"
                value={dateFrom}
                max={dateTo || undefined}
                onChange={(event) => setDateFrom(event.target.value)}
                className="!h-9 !w-[116px] !border-0 !bg-transparent !px-0 !text-xs sm:!w-[132px]"
              />
              <span className="text-xs text-ink-400">to</span>
              <Input
                type="date"
                aria-label="Dashboard end date"
                value={dateTo}
                min={dateFrom || undefined}
                onChange={(event) => setDateTo(event.target.value)}
                className="!h-9 !w-[116px] !border-0 !bg-transparent !px-0 !text-xs sm:!w-[132px]"
              />
            </div>
            <Button icon={RefreshCw} onClick={load} loading={loading}>
              Refresh
            </Button>
            <Link to="/reconciliation" className="focus-ring inline-flex">
              <Button variant="accent" icon={RefreshCw}>
                Run reconciliation
              </Button>
            </Link>
          </>
        }
      />

      {error && (
        <div role="alert" className="card mb-4 flex flex-wrap items-center justify-between gap-3 border-danger-text/20 bg-danger-bg px-4 py-3">
          <div className="min-w-0">
            <p className="text-xs font-semibold text-danger-text">Dashboard data could not be loaded</p>
            <p className="mt-0.5 break-words text-[11px] text-ink-600">{error}</p>
          </div>
          <Button size="sm" icon={RefreshCw} onClick={load}>
            Retry
          </Button>
        </div>
      )}

      {summary?.latest_run_id && (
        <p className="mb-4 text-xs text-ink-400">
          Latest run <span className="font-mono font-semibold text-ink-600">{summary.latest_run_id}</span> · all figures below are
          calculated from persisted records.
        </p>
      )}

      <div className="card mb-5 flex flex-wrap items-end gap-3 p-4">
        <Select
          label="Gateway"
          aria-label="Filter dashboard by gateway"
          value={gateway}
          onChange={(event) => {
            setGateway(event.target.value)
            setSelectedPeriod('')
          }}
          options={gatewayOptions}
          placeholder="All gateways"
          className="w-full sm:w-52"
        />
        <Select
          label="Time grain"
          aria-label="Analytics time granularity"
          value={granularity}
          onChange={(event) => setGranularity(event.target.value)}
          options={GRANULARITY_OPTIONS}
          className="w-full sm:w-36"
        />
        {gateway && (
          <Button variant="ghost" size="sm" onClick={() => setGateway('')} className="mb-0.5">
            Clear gateway
          </Button>
        )}
        <p className="ml-auto self-center text-[11px] leading-relaxed text-ink-400">
          Charts, KPIs and drill-downs use the same selected filters.
        </p>
      </div>

      <SectionLabel description="Captures, expected settlements and exceptions">Financial overview</SectionLabel>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-6">
        <KpiCard
          label="Payment volume"
          value={kpis.volume}
          format={(value) => formatCurrency(value, { compact: true })}
          icon={CreditCard}
          tone="accent"
          loading={loading}
          unavailable={unavailable}
          helper={gateway ? `${gateway} captures` : `${summary?.total_transactions ?? 0} transactions`}
          index={0}
        />
        <KpiCard
          label="Matched"
          value={kpis.matched}
          icon={BadgeCheck}
          tone="success"
          loading={loading}
          unavailable={unavailable}
          helper={gateway ? `${processed} processed` : `${summary?.total_orders ?? 0} merchant orders`}
          index={1}
        />
        <KpiCard
          label="Reconciliation rate"
          value={kpis.reconciliationRate}
          format={(value) => formatPercent(value)}
          icon={ShieldAlert}
          tone="navy"
          loading={loading}
          unavailable={unavailable}
          helper="Matched ÷ processed"
          index={2}
        />
        <KpiCard
          label="Unmatched"
          value={kpis.unmatched}
          icon={AlertTriangle}
          tone="danger"
          loading={loading}
          unavailable={unavailable}
          helper="Require investigation"
          index={3}
        />
        <KpiCard
          label="Discrepancy value"
          value={kpis.discrepancy}
          format={(value) => formatCurrency(value, { compact: true })}
          icon={ShieldAlert}
          tone="warning"
          loading={loading}
          unavailable={unavailable}
          helper={gateway ? 'Absolute exposure' : 'Absolute difference'}
          index={4}
        />
        <KpiCard
          label="Pending settlements"
          value={kpis.pending}
          icon={WalletCards}
          tone="warning"
          loading={loading}
          unavailable={unavailable}
          helper={`Refunds ${formatCurrency(analytics?.refunds?.refund_amount ?? 0, { compact: true })}`}
          index={5}
        />
      </div>

      <div className="mt-6">
        <SectionLabel description="Reference-first matching with Decimal-exact fee and tax calculations">
          Settlement analytics
        </SectionLabel>
        <div className="grid gap-5 xl:grid-cols-3">
          <div className="min-w-0 xl:col-span-2">
            <ChartCard
              title="Expected vs received settlement"
              description={`${granularity} comparison · click a period for its shortfall detail`}
              loading={loading}
              unavailable={unavailable}
              minHeight="min-h-[340px]"
            >
              <div className="flex h-full min-w-0 flex-col gap-3">
                <div className="min-h-[280px] flex-1">
                  <ExpectedReceivedChart
                    data={analytics?.settlement?.points || []}
                    onSelect={(period) => setSelectedPeriod((current) => (current === period ? '' : period))}
                    selectedPeriod={selectedPeriod}
                  />
                </div>
                {selectedPeriodRow && (
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-lg border border-line bg-slate-50 px-3 py-2 text-[11px]">
                    <span className="font-semibold text-ink-800">{selectedPeriodRow.label}</span>
                    <span className="text-ink-500">Expected {formatCurrency(selectedPeriodRow.expected)}</span>
                    <span className="text-ink-500">Received {formatCurrency(selectedPeriodRow.received)}</span>
                    <span className="font-semibold text-danger-text">Shortfall {formatCurrency(selectedPeriodRow.difference)}</span>
                    <span className="font-semibold text-warning-text">{formatPercent(selectedPeriodRow.shortfall_pct, 2)}</span>
                  </div>
                )}
              </div>
            </ChartCard>
          </div>
          <ChartCard
            title="Gateway performance"
            description="Captured volume, completed refunds and reconciliation rate"
            loading={loading}
            unavailable={unavailable}
            minHeight="min-h-[340px]"
          >
            <GatewayPerformanceChart
              data={gatewayRows}
              selectedGateway={gateway}
              onSelect={(name) => setGateway((current) => (current === name ? '' : name))}
            />
          </ChartCard>
        </div>

        <div className="mt-5 grid gap-5 xl:grid-cols-3">
          <ChartCard
            title="Payment volume"
            description="Successful captures grouped by month"
            loading={loading}
            unavailable={unavailable}
            minHeight="min-h-[340px]"
          >
            <VolumeAreaChart data={charts?.payment_volume || []} />
          </ChartCard>
          <ChartCard
            title="Reconciliation trend"
            description={trendMetric === 'rate' ? `Matched ÷ processed · ${granularity}` : `Outcome volume · ${granularity}`}
            loading={loading}
            unavailable={unavailable}
            minHeight="min-h-[340px]"
            action={
              <div className="flex rounded-lg border border-line bg-slate-50 p-0.5" role="group" aria-label="Reconciliation trend metric">
                {[
                  { value: 'volume', label: 'Volume' },
                  { value: 'rate', label: 'Success rate' },
                ].map((option) => (
                  <button
                    key={option.value}
                    type="button"
                    onClick={() => setTrendMetric(option.value)}
                    className={`focus-ring rounded-md px-2.5 py-1 text-[11px] font-semibold transition ${
                      trendMetric === option.value ? 'bg-white text-accent-700 shadow-sm' : 'text-ink-500'
                    }`}
                  >
                    {option.label}
                  </button>
                ))}
              </div>
            }
          >
            <ReconciliationTrendChart data={trendPoints} metric={trendMetric} />
          </ChartCard>
          <ChartCard
            title="Reconciliation outcome"
            description="Results from the latest reconciliation run"
            loading={loading}
            unavailable={unavailable}
            minHeight="min-h-[340px]"
            action={
              <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-semibold tabular-nums text-ink-600">
                {formatNumber(outcomeTotal)} processed
              </span>
            }
          >
            <OutcomeDistributionChart data={outcomeRows} />
          </ChartCard>
        </div>

        <div className="mt-5 grid gap-5 xl:grid-cols-3">
          <ChartCard title="Settlement trend" description="Net bank credits received per month" loading={loading} unavailable={unavailable}>
            <SettlementTrendChart data={charts?.settlement_trends || []} />
          </ChartCard>
          <ChartCard title="Capture statuses" description="Gateway transaction status mix" loading={loading} unavailable={unavailable}>
            <StatusDonut data={charts?.payment_status_distribution || []} compact />
          </ChartCard>
          <ChartCard title="Recent activity" description="Newest payments, settlements and refunds" loading={loading} unavailable={unavailable}>
            <div className="max-h-[240px] space-y-3 overflow-y-auto">
              {(activity?.recent_activity || []).slice(0, 4).map((item) => (
                <div key={item.id} className="flex items-center gap-2.5">
                  <ActivityIcon type={item.type} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-semibold text-ink-900" title={item.title}>{item.title}</p>
                    <p className="truncate text-[11px] text-ink-500">{formatRelative(item.timestamp)}</p>
                  </div>
                  <span className="shrink-0 text-xs font-semibold tabular-nums text-ink-800">{formatCurrency(item.amount)}</span>
                </div>
              ))}
              {!activity?.recent_activity?.length && <p className="py-8 text-center text-xs text-ink-400">No activity in the selected period.</p>}
            </div>
          </ChartCard>
        </div>
      </div>

      <div className="mt-6">
        <SectionLabel description="Exception counts, financial exposure and refund outcomes">
          Discrepancy & refund analytics
        </SectionLabel>
        <div className="grid gap-5 xl:grid-cols-3">
          <div className="min-w-0 xl:col-span-2">
            <ChartCard
              title="Discrepancy category analysis"
              description="Click a category to inspect the underlying records"
              loading={loading}
              unavailable={unavailable}
              action={
                <div className="flex rounded-lg border border-line bg-slate-50 p-0.5">
                  {[
                    { value: 'count', label: 'Count' },
                    { value: 'exposure', label: 'Exposure' },
                  ].map((option) => (
                    <button
                      key={option.value}
                      type="button"
                      onClick={() => setDiscrepancyMetric(option.value)}
                      className={`focus-ring rounded-md px-2.5 py-1 text-[11px] font-semibold transition ${
                        discrepancyMetric === option.value ? 'bg-white text-accent-700 shadow-sm' : 'text-ink-500'
                      }`}
                    >
                      {option.label}
                    </button>
                  ))}
                </div>
              }
            >
              <DiscrepancyCategoryChart
                data={analytics?.discrepancies?.categories || []}
                metric={discrepancyMetric}
                onSelect={(category) => navigate(`/discrepancies?type=${encodeURIComponent(category)}`)}
              />
            </ChartCard>
          </div>
          <ChartCard
            title="Refund analytics"
            description="Completed amount with refund status counts"
            loading={loading}
            unavailable={unavailable}
          >
            <RefundAnalyticsChart data={analytics?.refunds?.points || []} />
          </ChartCard>
        </div>
      </div>

      <div className="mt-6">
        <SectionLabel description="Exception queue and reconciliation engine context">Transaction details</SectionLabel>
        <div className="grid gap-5 xl:grid-cols-3">
          <div className="min-w-0 xl:col-span-2">
            <Card>
              <CardHeader
                title="Exceptions to review"
                description="Discrepancies detected by the latest run"
                action={
                  <Link to="/discrepancies" className="focus-ring inline-flex items-center gap-1 rounded text-xs font-semibold text-accent-600 hover:text-accent-700">
                    Investigate <ArrowRight className="h-3 w-3" />
                  </Link>
                }
              />
              {loading ? (
                <div className="space-y-3 p-5">
                  {[0, 1, 2].map((item) => <Skeleton key={item} className="h-12 w-full" />)}
                </div>
              ) : activity?.recent_discrepancies?.length ? (
                <div className="divide-y divide-line/70">
                  {activity.recent_discrepancies.map((item) => (
                    <Link
                      key={item.id}
                      to={`/discrepancies?search=${encodeURIComponent(item.transaction_reference)}`}
                      className="focus-ring flex flex-col gap-1 px-5 py-3 transition hover:bg-slate-50 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-xs font-semibold text-ink-900" title={item.discrepancy_type.replaceAll('_', ' ')}>
                          {item.discrepancy_type.replaceAll('_', ' ').toLowerCase().replace(/^./, (c) => c.toUpperCase())}
                        </p>
                        <p className="truncate font-mono text-[11px] text-ink-500" title={`${item.transaction_reference} · ${formatDateTime(item.detected_at)}`}>
                          {item.transaction_reference} · {formatDateTime(item.detected_at)}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-3">
                        <span className="whitespace-nowrap text-xs font-semibold tabular-nums text-danger-text">{formatCurrency(item.difference)}</span>
                        <StatusBadge status={item.investigation_status} dot={false} className="!text-[10px]" />
                      </div>
                    </Link>
                  ))}
                </div>
              ) : (
                <p className="px-5 py-10 text-center text-xs text-ink-400">No discrepancies detected in this period.</p>
              )}
            </Card>
          </div>

          <Card className="bg-navy-950 text-white">
            <div className="p-5">
              <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-accent-400">Reconciliation engine</p>
              <h3 className="mt-2 text-base font-semibold tracking-tight">Reference-first, decimal-exact matching</h3>
              <p className="mt-2 text-xs leading-relaxed text-slate-400">
                Gateway references are matched first, then order references validated by amount and date. Every fee, tax and
                refund is calculated with Decimal precision.
              </p>
              <Link to="/reconciliation" className="focus-ring mt-5 inline-flex">
                <Button variant="accent" size="sm" iconRight={ArrowRight}>
                  Open center
                </Button>
              </Link>
            </div>
          </Card>
        </div>
      </div>
    </div>
  )
}
