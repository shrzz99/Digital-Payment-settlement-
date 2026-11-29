import { useCallback, useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Download, RefreshCw, Search, ShieldCheck } from 'lucide-react'
import { DiscrepancyCategoryChart } from '../components/charts/AnalyticsCharts'
import ChartCard from '../components/charts/ChartCard'
import DetailRow from '../components/data/DetailRow'
import DetailSection from '../components/data/DetailSection'
import { StatusBadge } from '../components/ui/Badge'
import Button from '../components/ui/Button'
import { Card } from '../components/ui/Card'
import DataTable from '../components/ui/DataTable'
import Input from '../components/ui/Input'
import RefText from '../components/ui/RefText'
import Modal from '../components/ui/Modal'
import PageHeader from '../components/ui/PageHeader'
import Pagination from '../components/ui/Pagination'
import Select from '../components/ui/Select'
import { downloadReport } from '../api/reports'
import { fetchDiscrepancies, fetchDiscrepancyAnalytics, updateDiscrepancy } from '../api/reconciliation'
import { useToast } from '../context/ToastContext'
import useDebounce from '../hooks/useDebounce'
import { formatCurrency, formatDateTime } from '../utils/format'

const PAGE_SIZE = 20

const STATUS_OPTIONS = [
  { value: 'OPEN', label: 'Open' },
  { value: 'IN_REVIEW', label: 'In review' },
  { value: 'RESOLVED', label: 'Resolved' },
  { value: 'IGNORED', label: 'Ignored' },
]

const TYPE_OPTIONS = [
  'AMOUNT_MISMATCH',
  'MISSING_SETTLEMENT',
  'PARTIALLY_MATCHED',
  'DUPLICATE',
  'REFUND_MISMATCH',
  'PROCESSING_FEE_MISMATCH',
  'TAX_MISMATCH',
  'SETTLEMENT_NET_MISMATCH',
  'UNMATCHED_SETTLEMENT',
  'PENDING_SETTLEMENT',
].map((value) => ({ value, label: value.replaceAll('_', ' ').toLowerCase().replace(/^./, (c) => c.toUpperCase()) }))

function differenceClass(value) {
  const amount = Number(value || 0)
  if (amount < 0) return 'text-danger-text'
  if (amount > 0) return 'text-warning-text'
  return 'text-ink-400'
}

const columns = [
  {
    key: 'discrepancy_id',
    header: 'ID',
    render: (row) => <RefText value={row.discrepancy_id} strong className="!text-[11px]" />,
  },
  {
    key: 'transaction_reference',
    header: 'Transaction',
    render: (row) => <RefText value={row.transaction_reference} strong />,
  },
  { key: 'order_id', header: 'Order', render: (row) => <RefText value={row.order_id} /> },
  {
    key: 'discrepancy_type',
    header: 'Type',
    render: (row) => (
      <div className="min-w-0">
        <span className="inline-flex rounded-md bg-slate-100 px-2 py-1 text-[11px] font-semibold text-ink-700">
          {row.discrepancy_type.replaceAll('_', ' ').toLowerCase()}
        </span>
        <span className="mt-1 block max-w-[260px] truncate text-[11px] text-ink-500" title={row.explanation}>
          {row.explanation || 'Open the row for the full explanation'}
        </span>
      </div>
    ),
  },
  {
    key: 'difference',
    header: 'Difference',
    align: 'right',
    render: (row) => (
      <span className={`whitespace-nowrap font-semibold tabular-nums ${differenceClass(row.difference)}`}>
        {formatCurrency(row.difference)}
      </span>
    ),
  },
  {
    key: 'detected_at',
    header: 'Detected',
    render: (row) => (
      <span className="whitespace-nowrap text-xs text-ink-600" title={row.detected_at || ''}>
        {formatDateTime(row.detected_at)}
      </span>
    ),
  },
  {
    key: 'investigation_status',
    header: 'Investigation',
    render: (row) => <StatusBadge status={row.investigation_status} />,
  },
]

export default function Discrepancies() {
  const [searchParams] = useSearchParams()
  const urlSearch = searchParams.get('search') || ''
  const urlType = searchParams.get('type') || ''
  const [search, setSearch] = useState(urlSearch)
  const debouncedSearch = useDebounce(search, 300)
  const [status, setStatus] = useState('')
  const [type, setType] = useState(urlType)
  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo] = useState('')
  const [metric, setMetric] = useState('count')
  const [page, setPage] = useState(1)
  const [data, setData] = useState({ items: [], total: 0, pages: 1 })
  const [analytics, setAnalytics] = useState(null)
  const [loading, setLoading] = useState(true)
  const [selected, setSelected] = useState(null)
  const [newStatus, setNewStatus] = useState('OPEN')
  const [saving, setSaving] = useState(false)
  const toast = useToast()

  useEffect(() => {
    setSearch(urlSearch)
    setType(urlType)
    setPage(1)
  }, [urlSearch, urlType])

  useEffect(() => {
    setPage(1)
  }, [debouncedSearch, status, type, dateFrom, dateTo])

  const params = {
    page,
    page_size: PAGE_SIZE,
    search: debouncedSearch.trim() || undefined,
    status: status || undefined,
    discrepancy_type: type || undefined,
    date_from: dateFrom ? `${dateFrom}T00:00:00` : undefined,
    date_to: dateTo ? `${dateTo}T23:59:59` : undefined,
  }
  const analyticsParams = {
    status: status || undefined,
    date_from: params.date_from,
    date_to: params.date_to,
  }

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const [rows, summary] = await Promise.all([
        fetchDiscrepancies(params),
        fetchDiscrepancyAnalytics(analyticsParams),
      ])
      setData(rows)
      setAnalytics(summary)
    } catch (error) {
      toast.error('Could not load discrepancies', error.normalizedMessage)
    } finally {
      setLoading(false)
    }
  }, [page, debouncedSearch, status, type, dateFrom, dateTo, toast])

  useEffect(() => {
    load()
  }, [load])

  const openDetail = (row) => {
    setSelected(row)
    setNewStatus(row.investigation_status)
  }

  const saveStatus = async (value = newStatus) => {
    if (!selected) return
    setSaving(true)
    try {
      const updated = await updateDiscrepancy(selected.id, value)
      setSelected(updated)
      setNewStatus(updated.investigation_status)
      toast.success('Investigation updated', `${updated.discrepancy_id} is now ${updated.investigation_status.replaceAll('_', ' ').toLowerCase()}.`)
      await load()
    } catch (error) {
      toast.error('Could not update status', error.normalizedMessage)
    } finally {
      setSaving(false)
    }
  }

  const handleExport = async () => {
    try {
      const { page: _page, page_size: _size, ...rest } = params
      await downloadReport('discrepancy', 'csv', rest)
      toast.success('Report downloaded', 'The discrepancy report CSV is ready.')
    } catch (error) {
      toast.error('Export failed', error.normalizedMessage)
    }
  }

  const resetFilters = () => {
    setSearch('')
    setStatus('')
    setType('')
    setDateFrom('')
    setDateTo('')
    setPage(1)
  }

  const hasFilters = Boolean(search || status || type || dateFrom || dateTo)
  const typeOptions = [...TYPE_OPTIONS]
  for (const category of analytics?.categories || []) {
    if (!typeOptions.some((option) => option.value === category.category)) {
      typeOptions.push({
        value: category.category,
        label: category.category.replaceAll('_', ' ').toLowerCase().replace(/^./, (c) => c.toUpperCase()),
      })
    }
  }

  return (
    <div>
      <PageHeader
        eyebrow="Intelligence"
        title="Discrepancies"
        description="Every exception with a plain-language explanation and an auditable investigation status."
        actions={
          <>
            <Button icon={RefreshCw} onClick={load} loading={loading}>Refresh</Button>
            <Button icon={Download} onClick={handleExport}>Export CSV</Button>
          </>
        }
      />

      <div className="mb-5 grid gap-5 xl:grid-cols-3">
        <div className="min-w-0 xl:col-span-2">
          <ChartCard
            title="Discrepancy category analysis"
            description="Click any category to filter the exception table below"
            loading={loading || !analytics}
            minHeight="min-h-[280px]"
            action={
              <div className="flex rounded-lg border border-line bg-slate-50 p-0.5">
                {[
                  { value: 'count', label: 'Count' },
                  { value: 'exposure', label: 'Exposure' },
                ].map((option) => (
                  <button
                    key={option.value}
                    type="button"
                    onClick={() => setMetric(option.value)}
                    className={`focus-ring rounded-md px-2.5 py-1 text-[11px] font-semibold transition ${
                      metric === option.value ? 'bg-white text-accent-700 shadow-sm' : 'text-ink-500'
                    }`}
                  >
                    {option.label}
                  </button>
                ))}
              </div>
            }
          >
            <DiscrepancyCategoryChart
              data={analytics?.categories || []}
              metric={metric}
              selectedCategory={type}
              onSelect={(category) => {
                setType((current) => (current === category ? '' : category))
                setPage(1)
              }}
            />
          </ChartCard>
        </div>
        <Card className="p-5">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-ink-500">Category summary</p>
          <div className="mt-4 space-y-4">
            <div>
              <p className="text-[11px] text-ink-400">Total records</p>
              <p className="mt-1 text-2xl font-semibold tabular-nums text-ink-900">
                {(analytics?.total_records || 0).toLocaleString('en-IN')}
              </p>
            </div>
            <div className="border-t border-line pt-4">
              <p className="text-[11px] text-ink-400">Total absolute exposure</p>
              <p className="mt-1 text-2xl font-semibold tabular-nums text-danger-text">
                {formatCurrency(analytics?.total_exposure || 0, { compact: true })}
              </p>
            </div>
            <div className="grid grid-cols-2 gap-3 border-t border-line pt-4">
              <div>
                <p className="text-[11px] text-ink-400">Open logs</p>
                <p className="mt-1 text-lg font-semibold tabular-nums text-warning-text">
                  {(analytics?.categories || []).reduce((sum, item) => sum + item.open_count, 0).toLocaleString('en-IN')}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-ink-400">Resolved / ignored</p>
                <p className="mt-1 text-lg font-semibold tabular-nums text-success-text">
                  {(analytics?.categories || []).reduce((sum, item) => sum + item.resolved_count, 0).toLocaleString('en-IN')}
                </p>
              </div>
            </div>
          </div>
        </Card>
      </div>

      <div className="card mb-4 p-4">
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          <Input
            icon={Search}
            placeholder="Search ID, transaction or explanation…"
            aria-label="Search discrepancies"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
          <Select
            aria-label="Filter by investigation status"
            value={status}
            onChange={(event) => setStatus(event.target.value)}
            options={STATUS_OPTIONS}
            placeholder="All investigation statuses"
          />
          <Select
            aria-label="Filter by discrepancy type"
            value={type}
            onChange={(event) => setType(event.target.value)}
            options={typeOptions}
            placeholder="All discrepancy types"
          />
        </div>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <Input type="date" aria-label="Detected from" value={dateFrom} onChange={(event) => setDateFrom(event.target.value)} />
          <Input type="date" aria-label="Detected to" value={dateTo} onChange={(event) => setDateTo(event.target.value)} />
        </div>
        <div className="mt-3 flex items-center justify-between gap-3 border-t border-line pt-3">
          <p className="text-xs text-ink-400">{data.total.toLocaleString('en-IN')} discrepancies in view</p>
          {hasFilters && <Button variant="ghost" size="sm" onClick={resetFilters}>Clear filters</Button>}
        </div>
      </div>

      <div className="card overflow-hidden">
        <DataTable
          columns={columns}
          rows={data.items}
          loading={loading}
          onRowClick={openDetail}
          emptyTitle="No discrepancies found"
          emptyDescription="Adjust the filters, or run reconciliation to detect new exceptions."
          footer={
            <Pagination
              page={data.page || page}
              pages={data.pages || 1}
              total={data.total}
              pageSize={PAGE_SIZE}
              onPageChange={setPage}
            />
          }
        />
      </div>

      <Modal
        open={selected !== null}
        onClose={() => setSelected(null)}
        title="Discrepancy investigation"
        description={selected?.discrepancy_id}
        size="lg"
        footer={
          <>
            <Button onClick={() => setSelected(null)} disabled={saving}>Close</Button>
            <Button
              variant="accent"
              icon={ShieldCheck}
              loading={saving}
              disabled={newStatus === selected?.investigation_status}
              onClick={() => saveStatus()}
            >
              Save status
            </Button>
          </>
        }
      >
        {selected && (
          <div className="space-y-4">
            <DetailSection title="What happened" description={selected.explanation}>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                <DetailRow label="Type" value={selected.discrepancy_type.replaceAll('_', ' ').toLowerCase().replace(/^./, (c) => c.toUpperCase())} />
                <DetailRow label="Transaction" value={<RefText value={selected.transaction_reference} strong />} />
                <DetailRow label="Order" value={<RefText value={selected.order_id} />} />
                <DetailRow label="Expected" value={formatCurrency(selected.expected_amount)} />
                <DetailRow label="Received" value={formatCurrency(selected.received_amount)} />
                <DetailRow label="Difference" value={<span className={differenceClass(selected.difference)}>{formatCurrency(selected.difference)}</span>} />
                <DetailRow label="Detected" value={formatDateTime(selected.detected_at)} />
                <DetailRow label="Current status" value={<StatusBadge status={selected.investigation_status} />} />
              </div>
            </DetailSection>

            <DetailSection title="Update investigation">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
                <Select
                  label="New status"
                  value={newStatus}
                  onChange={(event) => setNewStatus(event.target.value)}
                  options={STATUS_OPTIONS}
                  className="sm:w-64"
                />
                <div className="flex flex-wrap gap-2">
                  <Button size="sm" loading={saving} disabled={selected.investigation_status === 'IN_REVIEW'} onClick={() => saveStatus('IN_REVIEW')}>
                    Mark in review
                  </Button>
                  <Button size="sm" loading={saving} disabled={selected.investigation_status === 'RESOLVED'} onClick={() => saveStatus('RESOLVED')}>
                    Mark resolved
                  </Button>
                </div>
              </div>
            </DetailSection>
          </div>
        )}
      </Modal>
    </div>
  )
}
