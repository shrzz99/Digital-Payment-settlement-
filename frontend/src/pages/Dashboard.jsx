import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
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
import { Skeleton } from '../components/ui/Skeleton'
import { fetchDashboardActivity, fetchDashboardCharts, fetchDashboardSummary } from '../api/dashboard'
import { useToast } from '../context/ToastContext'
import { formatCurrency, formatDateTime, formatPercent, formatRelative } from '../utils/format'

const ACTIVITY_ICONS = {
  PAYMENT: CreditCard,
  SETTLEMENT: WalletCards,
  REFUND: RotateCcw,
}

function ActivityIcon({ type }) {
  const Icon = ACTIVITY_ICONS[type] || CreditCard
  return (
    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-ink-500">
      <Icon className="h-4 w-4" strokeWidth={1.9} />
    </span>
  )
}

export default function Dashboard() {
  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo] = useState('')
  const [summary, setSummary] = useState(null)
  const [charts, setCharts] = useState(null)
  const [activity, setActivity] = useState(null)
  const [loading, setLoading] = useState(true)
  const toast = useToast()

  const load = useCallback(async () => {
    const params = {
      date_from: dateFrom ? `${dateFrom}T00:00:00` : undefined,
      date_to: dateTo ? `${dateTo}T23:59:59` : undefined,
    }
    setLoading(true)
    try {
      const [summaryData, chartsData, activityData] = await Promise.all([
        fetchDashboardSummary(params),
        fetchDashboardCharts(params),
        fetchDashboardActivity(params),
      ])
      setSummary(summaryData)
      setCharts(chartsData)
      setActivity(activityData)
    } catch (error) {
      toast.error('Could not load the dashboard', error.normalizedMessage)
    } finally {
      setLoading(false)
    }
  }, [dateFrom, dateTo, toast])

  useEffect(() => {
    load()
  }, [load])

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

      {summary?.latest_run_id && (
        <p className="mb-4 text-xs text-ink-400">
          Latest run <span className="font-mono font-semibold text-ink-600">{summary.latest_run_id}</span> · all figures below are
          calculated from persisted records.
        </p>
      )}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-6">
        <KpiCard
          label="Payment volume"
          value={summary?.total_transaction_volume ?? 0}
          format={(value) => formatCurrency(value, { compact: true })}
          icon={CreditCard}
          tone="accent"
          loading={loading}
          helper={`${summary?.total_transactions ?? 0} transactions`}
          index={0}
        />
        <KpiCard
          label="Matched"
          value={summary?.successfully_reconciled ?? 0}
          icon={BadgeCheck}
          tone="success"
          loading={loading}
          helper={`${summary?.total_orders ?? 0} merchant orders`}
          index={1}
        />
        <KpiCard
          label="Reconciliation rate"
          value={summary?.reconciliation_rate ?? 0}
          format={(value) => formatPercent(value)}
          icon={ShieldAlert}
          tone="navy"
          loading={loading}
          helper="Matched ÷ processed"
          index={2}
        />
        <KpiCard
          label="Unmatched"
          value={summary?.unmatched_transactions ?? 0}
          icon={AlertTriangle}
          tone="danger"
          loading={loading}
          helper="Require investigation"
          index={3}
        />
        <KpiCard
          label="Discrepancy value"
          value={summary?.total_discrepancy_amount ?? 0}
          format={(value) => formatCurrency(value, { compact: true })}
          icon={ShieldAlert}
          tone="warning"
          loading={loading}
          helper="Absolute difference"
          index={4}
        />
        <KpiCard
          label="Pending settlements"
          value={summary?.pending_settlements ?? 0}
          icon={WalletCards}
          tone="warning"
          loading={loading}
          helper={`Refunds ${formatCurrency(summary?.total_refunds ?? 0, { compact: true })}`}
          index={5}
        />
      </div>

      <div className="mt-5 grid gap-5 xl:grid-cols-3">
        <div className="min-w-0 xl:col-span-2">
          <ChartCard title="Payment volume" description="Successful captures grouped by month" loading={loading}>
            <VolumeAreaChart data={charts?.payment_volume || []} />
          </ChartCard>
        </div>
        <ChartCard title="Reconciliation outcome" description="Latest run result distribution" loading={loading}>
          <StatusDonut data={charts?.reconciliation_status || []} compact />
        </ChartCard>
      </div>

      <div className="mt-5 grid gap-5 xl:grid-cols-3">
        <ChartCard title="Settlement trend" description="Net bank credits received per month" loading={loading}>
          <SettlementTrendChart data={charts?.settlement_trends || []} />
        </ChartCard>
        <ChartCard title="Capture statuses" description="Gateway transaction status mix" loading={loading}>
          <StatusDonut data={charts?.payment_status_distribution || []} compact />
        </ChartCard>

        <Card>
          <CardHeader
            title="Recent activity"
            description="Newest payments, settlements and refunds"
            action={
              <Link to="/payments" className="focus-ring inline-flex items-center gap-1 rounded text-xs font-semibold text-accent-600 hover:text-accent-700">
                View all <ArrowRight className="h-3 w-3" />
              </Link>
            }
          />
          <div className="max-h-[320px] divide-y divide-line/70 overflow-y-auto px-5">
            {loading ? (
              <div className="space-y-3 py-4">
                {[0, 1, 2, 3].map((item) => <Skeleton key={item} className="h-10 w-full" />)}
              </div>
            ) : activity?.recent_activity?.length ? (
              activity.recent_activity.map((item) => (
                <div key={item.id} className="flex items-center gap-3 py-3">
                  <ActivityIcon type={item.type} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-semibold text-ink-900" title={item.title}>{item.title}</p>
                    <p className="truncate text-[11px] text-ink-500" title={`${item.subtitle} · ${formatRelative(item.timestamp)}`}>
                      {item.subtitle} · {formatRelative(item.timestamp)}
                    </p>
                  </div>
                  <div className="shrink-0 text-right">
                    <p className="whitespace-nowrap text-xs font-semibold tabular-nums text-ink-800">{formatCurrency(item.amount)}</p>
                    <StatusBadge status={item.status} dot={false} className="mt-1 !text-[10px]" />
                  </div>
                </div>
              ))
            ) : (
              <p className="py-8 text-center text-xs text-ink-400">No activity in the selected period.</p>
            )}
          </div>
        </Card>
      </div>

      <div className="mt-5 grid gap-5 xl:grid-cols-3">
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
                      <StatusBadge status={item.investigation_status} dot={false} />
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
  )
}
