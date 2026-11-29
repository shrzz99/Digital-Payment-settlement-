import { useCallback, useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { ArrowRight, BadgeCheck, Clock3, Play, RefreshCw, ShieldAlert, Workflow } from 'lucide-react'
import { ReconciliationTrendChart, RunComparisonChart } from '../components/charts/AnalyticsCharts'
import ChartCard from '../components/charts/ChartCard'
import DetailRow from '../components/data/DetailRow'
import DetailSection from '../components/data/DetailSection'
import { StatusBadge } from '../components/ui/Badge'
import Button from '../components/ui/Button'
import { Card, CardHeader } from '../components/ui/Card'
import DataTable from '../components/ui/DataTable'
import Input from '../components/ui/Input'
import RefText from '../components/ui/RefText'
import KpiCard from '../components/ui/KpiCard'
import Modal from '../components/ui/Modal'
import PageHeader from '../components/ui/PageHeader'
import Pagination from '../components/ui/Pagination'
import Select from '../components/ui/Select'
import {
  fetchReconciliationResult,
  fetchReconciliationResults,
  fetchReconciliationRuns,
  fetchReconciliationSummary,
  fetchReconciliationTrend,
  runReconciliation,
} from '../api/reconciliation'
import { useToast } from '../context/ToastContext'
import useDebounce from '../hooks/useDebounce'
import { formatCurrency, formatDateTime } from '../utils/format'
import { statusMeta, TONE_DOTS } from '../utils/status'

const PAGE_SIZE = 20

const GRANULARITY_OPTIONS = [
  { value: 'day', label: 'Daily' },
  { value: 'week', label: 'Weekly' },
  { value: 'month', label: 'Monthly' },
]

const STATUS_OPTIONS = [
  'MATCHED',
  'PARTIALLY_MATCHED',
  'PENDING',
  'UNMATCHED',
  'MISSING_SETTLEMENT',
  'AMOUNT_MISMATCH',
  'REFUND_MISMATCH',
  'DUPLICATE',
].map((value) => ({ value, label: value.replaceAll('_', ' ').toLowerCase().replace(/^./, (c) => c.toUpperCase()) }))

const resultColumns = [
  {
    key: 'transaction_id',
    header: 'Transaction',
    sortable: true,
    render: (row) => <RefText value={row.transaction_id} strong />,
  },
  { key: 'order_id', header: 'Order', render: (row) => <RefText value={row.order_id} /> },
  {
    key: 'gateway_reference_id',
    header: 'Gateway ref',
    render: (row) => <RefText value={row.gateway_reference_id} />,
  },
  {
    key: 'expected_amount',
    header: 'Expected',
    sortable: true,
    align: 'right',
    render: (row) => <span className="tabular-nums text-ink-700">{formatCurrency(row.expected_amount)}</span>,
  },
  {
    key: 'received_amount',
    header: 'Received',
    sortable: true,
    align: 'right',
    render: (row) => <span className="tabular-nums text-ink-700">{formatCurrency(row.received_amount)}</span>,
  },
  {
    key: 'difference',
    header: 'Difference',
    sortable: true,
    align: 'right',
    render: (row) => (
      <span
        className={`whitespace-nowrap font-semibold tabular-nums ${
          Number(row.difference) < 0 ? 'text-danger-text' : Number(row.difference) > 0 ? 'text-warning-text' : 'text-ink-400'
        }`}
      >
        {formatCurrency(row.difference)}
      </span>
    ),
  },
  { key: 'status', header: 'Status', sortable: true, render: (row) => <StatusBadge status={row.status} /> },
]

function formatDetailValue(value) {
  if (value === null || value === undefined || value === '') return '—'
  if (typeof value === 'object') return JSON.stringify(value)
  return String(value)
}

function ResultDetail({ payload }) {
  const { result, discrepancies, run } = payload
  return (
    <div className="space-y-4">
      <DetailSection title="Result" description={`Run ${run?.run_id || '—'} · ${formatDateTime(result.created_at)}`}>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <DetailRow label="Transaction" value={<RefText value={result.transaction_id} strong />} />
          <DetailRow label="Order" value={<RefText value={result.order_id} />} />
          <DetailRow label="Status" value={<StatusBadge status={result.status} />} />
          <DetailRow label="Expected" value={formatCurrency(result.expected_amount)} />
          <DetailRow label="Received" value={formatCurrency(result.received_amount)} />
          <DetailRow label="Difference" value={formatCurrency(result.difference)} />
          <DetailRow label="Reason" value={result.discrepancy_reason || 'No discrepancy'} className="sm:col-span-3" />
        </div>
      </DetailSection>

      {Object.keys(result.details || {}).length > 0 && (
        <DetailSection title="Matching evidence" description="Fields captured when this result was produced.">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {Object.entries(result.details).map(([key, value]) => (
              <DetailRow key={key} label={key.replaceAll('_', ' ')} value={formatDetailValue(value)} />
            ))}
          </div>
        </DetailSection>
      )}

      <DetailSection title="Discrepancy log">
        {discrepancies.length ? (
          <div className="space-y-2">
            {discrepancies.map((item) => (
              <div key={item.id} className="rounded-lg border border-line bg-white px-3 py-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-ink-900">{item.discrepancy_type.replaceAll('_', ' ')}</p>
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-semibold tabular-nums text-danger-text">{formatCurrency(item.difference)}</span>
                    <StatusBadge status={item.investigation_status} dot={false} />
                  </div>
                </div>
                <p className="mt-1.5 text-xs leading-relaxed text-ink-500">{item.explanation}</p>
                <Link
                  to={`/discrepancies?search=${encodeURIComponent(item.transaction_reference)}`}
                  className="focus-ring mt-2 inline-flex rounded text-[11px] font-semibold text-accent-600 hover:text-accent-700"
                >
                  Open investigation →
                </Link>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-xs text-ink-500">No discrepancy was logged for this result.</p>
        )}
      </DetailSection>
    </div>
  )
}

export default function ReconciliationCenter() {
  const [searchParams] = useSearchParams()
  const urlSearch = searchParams.get('search') || ''
  const [search, setSearch] = useState(urlSearch)
  const debouncedSearch = useDebounce(search, 300)
  const [runId, setRunId] = useState('')
  const [status, setStatus] = useState('')
  const [granularity, setGranularity] = useState('day')
  const [sortBy, setSortBy] = useState('id')
  const [sortDir, setSortDir] = useState('desc')
  const [page, setPage] = useState(1)
  const [summary, setSummary] = useState(null)
  const [runs, setRuns] = useState([])
  const [trend, setTrend] = useState(null)
  const [results, setResults] = useState({ items: [], total: 0, pages: 1 })
  const [loading, setLoading] = useState(true)
  const [running, setRunning] = useState(false)
  const [detail, setDetail] = useState(null)
  const [detailLoading, setDetailLoading] = useState(false)
  const toast = useToast()

  useEffect(() => {
    setSearch(urlSearch)
    setPage(1)
  }, [urlSearch])

  useEffect(() => {
    setPage(1)
  }, [debouncedSearch, runId, status])

  const loadOverview = useCallback(async () => {
    try {
      const [summaryData, runsData, trendData] = await Promise.all([
        fetchReconciliationSummary(),
        fetchReconciliationRuns(20),
        fetchReconciliationTrend({ granularity, run_id: runId || undefined }),
      ])
      setSummary(summaryData)
      setRuns(runsData)
      setTrend(trendData)
      setRunId((current) => current || summaryData.run_id || runsData[0]?.run_id || '')
    } catch (error) {
      toast.error('Could not load reconciliation overview', error.normalizedMessage)
    }
  }, [granularity, runId, toast])

  const loadResults = useCallback(async () => {
    setLoading(true)
    try {
      const data = await fetchReconciliationResults({
        page,
        page_size: PAGE_SIZE,
        run_id: runId || undefined,
        status: status || undefined,
        search: debouncedSearch.trim() || undefined,
        sort_by: sortBy,
        sort_dir: sortDir,
      })
      setResults(data)
    } catch (error) {
      toast.error('Could not load results', error.normalizedMessage)
    } finally {
      setLoading(false)
    }
  }, [page, runId, status, debouncedSearch, sortBy, sortDir, toast])

  useEffect(() => {
    loadOverview()
  }, [loadOverview])

  useEffect(() => {
    loadResults()
  }, [loadResults])

  const handleRun = async () => {
    setRunning(true)
    try {
      const response = await runReconciliation()
      toast.success('Reconciliation complete', `Run ${response.run.run_id}: ${response.summary.matched} matched, ${response.summary.discrepant} discrepant.`)
      await loadOverview()
      setRunId(response.run.run_id)
      setPage(1)
    } catch (error) {
      toast.error('Reconciliation failed', error.normalizedMessage)
    } finally {
      setRunning(false)
    }
  }

  const openResult = async (row) => {
    setDetail({ loading: true })
    setDetailLoading(true)
    try {
      const payload = await fetchReconciliationResult(row.id)
      setDetail(payload)
    } catch (error) {
      setDetail({ error: error.normalizedMessage })
    } finally {
      setDetailLoading(false)
    }
  }

  const statusCounts = summary?.status_counts || {}
  const totalCount = Object.values(statusCounts).reduce((sum, value) => sum + Number(value || 0), 0) || 1

  const resetFilters = () => {
    setSearch('')
    setStatus('')
    setRunId(summary?.run_id || runs[0]?.run_id || '')
    setSortBy('id')
    setSortDir('desc')
    setPage(1)
  }

  const hasFilters = Boolean(search || status || (runId && runId !== (summary?.run_id || runs[0]?.run_id)))

  return (
    <div>
      <PageHeader
        eyebrow="Intelligence"
        title="Reconciliation Center"
        description="Run the matching engine, inspect every result and follow the evidence behind each exception."
        actions={
          <>
            <Button icon={RefreshCw} onClick={() => { loadOverview(); loadResults() }} loading={loading}>
              Refresh
            </Button>
            <Button variant="accent" icon={Play} loading={running} onClick={handleRun}>
              Run reconciliation
            </Button>
          </>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard label="Records processed" value={summary?.records_processed ?? 0} icon={Workflow} tone="accent" helper={summary?.run_id || 'No run yet'} index={0} />
        <KpiCard label="Matched" value={summary?.matched ?? 0} icon={BadgeCheck} tone="success" helper={`${summary?.partially_matched ?? 0} partially matched`} index={1} />
        <KpiCard label="Unmatched" value={summary?.unmatched ?? 0} icon={ShieldAlert} tone="danger" helper={`${summary?.discrepant ?? 0} discrepant`} index={2} />
        <KpiCard
          label="Discrepancy value"
          value={summary?.discrepancy_total ?? 0}
          format={(value) => formatCurrency(value, { compact: true })}
          icon={Clock3}
          tone="warning"
          helper="Absolute difference"
          index={3}
        />
      </div>

      <div className="mt-5 grid gap-5 xl:grid-cols-3">
        <div className="min-w-0 xl:col-span-2">
          <ChartCard
            title="Reconciliation performance trend"
            description={`${granularity} processed, matched, partial and unmatched records with success rate`}
            loading={loading}
            minHeight="min-h-[280px]"
            action={
              <Select
                aria-label="Trend granularity"
                value={granularity}
                onChange={(event) => setGranularity(event.target.value)}
                options={GRANULARITY_OPTIONS}
                className="!h-8 !w-28 !text-xs"
              />
            }
          >
            <ReconciliationTrendChart data={trend?.points || []} />
          </ChartCard>
        </div>
        <ChartCard
          title="Run comparison"
          description="Recent runs by matched count and discrepancy value"
          loading={loading}
          minHeight="min-h-[280px]"
        >
          <RunComparisonChart
            data={trend?.runs || []}
            selectedRun={runId}
            onSelect={(id) => {
              setRunId(id)
              setPage(1)
            }}
          />
        </ChartCard>
      </div>

      <div className="mt-5 grid gap-5 xl:grid-cols-3">
        <div className="card min-w-0 p-5 xl:col-span-2">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-ink-900">Outcome distribution</h3>
              <p className="mt-1 text-xs text-ink-500">Status counts from the latest reconciliation run.</p>
            </div>
            {summary?.generated_at && <span className="text-[11px] text-ink-400">{formatDateTime(summary.generated_at)}</span>}
          </div>
          <div className="mt-4 space-y-2.5">
            {Object.entries(statusCounts).length ? (
              Object.entries(statusCounts).map(([statusKey, count]) => (
                <div key={statusKey} className="flex items-center gap-3">
                  <span className="w-36 shrink-0 truncate text-xs text-ink-600 sm:w-44" title={statusKey.replaceAll('_', ' ')}>
                    {statusKey.replaceAll('_', ' ').toLowerCase().replace(/^./, (c) => c.toUpperCase())}
                  </span>
                  <div className="h-2 min-w-0 flex-1 overflow-hidden rounded-full bg-slate-100">
                    <div
                      className={`h-full rounded-full ${TONE_DOTS[statusMeta(statusKey).tone] || 'bg-accent-500'}`}
                      style={{ width: `${Math.max(2, (Number(count) / totalCount) * 100)}%` }}
                    />
                  </div>
                  <span className="w-10 shrink-0 text-right text-xs font-semibold tabular-nums text-ink-800">{count}</span>
                </div>
              ))
            ) : (
              <p className="py-4 text-center text-xs text-ink-400">Run reconciliation to populate these counts.</p>
            )}
          </div>
          <div className="mt-4 grid gap-3 border-t border-line pt-4 text-xs sm:grid-cols-3">
            <DetailRow label="Expected total" value={formatCurrency(summary?.expected_total ?? 0)} />
            <DetailRow label="Received total" value={formatCurrency(summary?.received_total ?? 0)} />
            <DetailRow label="Discrepancy total" value={formatCurrency(summary?.discrepancy_total ?? 0)} />
          </div>
        </div>

        <Card>
          <CardHeader title="Run history" description="Most recent engine executions" />
          <div className="max-h-[330px] divide-y divide-line/70 overflow-y-auto px-5">
            {runs.length ? (
              runs.map((run) => (
                <button
                  key={run.id}
                  type="button"
                  onClick={() => { setRunId(run.run_id); setPage(1) }}
                  className={`focus-ring block w-full rounded-lg px-2 py-3 text-left transition ${
                    runId === run.run_id ? 'bg-accent-50 text-accent-700' : 'hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-3">
                    <span className="font-mono text-[11px] font-semibold">{run.run_id}</span>
                    <StatusBadge status={run.status} dot={false} />
                  </div>
                  <p className="mt-1 text-[11px] text-ink-400">
                    {formatDateTime(run.started_at)} · {run.records_processed} records · {run.matched_count} matched
                  </p>
                </button>
              ))
            ) : (
              <p className="py-8 text-center text-xs text-ink-400">No runs recorded yet.</p>
            )}
          </div>
        </Card>
      </div>

      <div className="card mt-5 p-4">
        <div className="grid gap-3 md:grid-cols-3">
          <Input
            placeholder="Search transaction, order or reference…"
            aria-label="Search results"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
          <Select
            aria-label="Filter results by status"
            value={status}
            onChange={(event) => setStatus(event.target.value)}
            options={STATUS_OPTIONS}
            placeholder="All result statuses"
          />
          <Select
            aria-label="Filter results by run"
            value={runId}
            onChange={(event) => setRunId(event.target.value)}
            options={runs.map((run) => ({ value: run.run_id, label: run.run_id }))}
            placeholder="All runs"
          />
        </div>
        <div className="mt-3 flex items-center justify-between gap-3 border-t border-line pt-3">
          <p className="text-xs text-ink-400">{results.total.toLocaleString('en-IN')} results in the selected run</p>
          {hasFilters && (
            <Button variant="ghost" size="sm" onClick={resetFilters}>
              Clear filters
            </Button>
          )}
        </div>
      </div>

      <div className="card mt-4 overflow-hidden">
        <DataTable
          columns={resultColumns}
          rows={results.items}
          loading={loading}
          onRowClick={openResult}
          sortBy={sortBy}
          sortDir={sortDir}
          onSort={(key, dir) => { setSortBy(key); setSortDir(dir) }}
          footer={
            <Pagination
              page={results.page || page}
              pages={results.pages || 1}
              total={results.total}
              pageSize={PAGE_SIZE}
              onPageChange={setPage}
            />
          }
        />
      </div>

      <Modal
        open={detail !== null}
        onClose={() => setDetail(null)}
        title="Reconciliation evidence"
        description="Result, matching evidence and all logged discrepancies"
        size="xl"
        footer={<Button onClick={() => setDetail(null)}>Close</Button>}
      >
        {detail?.loading || detailLoading ? (
          <p className="py-6 text-center text-xs text-ink-400">Loading evidence…</p>
        ) : detail?.error ? (
          <p className="rounded-lg bg-danger-bg px-4 py-3 text-sm text-danger-text">{detail.error}</p>
        ) : (
          <ResultDetail payload={detail} />
        )}
      </Modal>

      <div className="mt-5 flex items-center justify-end">
        <Link to="/discrepancies" className="focus-ring inline-flex">
          <Button variant="secondary" iconRight={ArrowRight}>Investigate discrepancies</Button>
        </Link>
      </div>
    </div>
  )
}
