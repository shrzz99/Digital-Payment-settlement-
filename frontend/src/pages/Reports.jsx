import { useCallback, useEffect, useState } from 'react'
import { Download, FileText, RefreshCw, TableProperties } from 'lucide-react'
import { StatusBadge } from '../components/ui/Badge'
import Button from '../components/ui/Button'
import { Card, CardHeader } from '../components/ui/Card'
import DataTable from '../components/ui/DataTable'
import Input from '../components/ui/Input'
import KpiCard from '../components/ui/KpiCard'
import PageHeader from '../components/ui/PageHeader'
import Select from '../components/ui/Select'
import { fetchGatewayPerformance } from '../api/dashboard'
import { downloadReport, fetchReportRows, fetchReportSummary } from '../api/reports'
import { useToast } from '../context/ToastContext'
import { formatCurrency, formatDateTime, formatNumber } from '../utils/format'

const KINDS = [
  { value: 'summary', label: 'Executive summary' },
  { value: 'date', label: 'Daily reconciliation' },
  { value: 'transaction', label: 'Transaction detail' },
  { value: 'settlement', label: 'Bank settlement detail' },
  { value: 'gateway', label: 'Gateway performance' },
  { value: 'discrepancy', label: 'Discrepancy log' },
  { value: 'discrepancy_analysis', label: 'Discrepancy analysis' },
  { value: 'refund', label: 'Refund report' },
  { value: 'reconciliation_history', label: 'Reconciliation history' },
]

const STATUS_OPTIONS = [
  'MATCHED',
  'PARTIALLY_MATCHED',
  'PENDING',
  'UNMATCHED',
  'MISSING_SETTLEMENT',
  'AMOUNT_MISMATCH',
  'DUPLICATE',
  'REFUND_MISMATCH',
].map((value) => ({ value, label: value.replaceAll('_', ' ').toLowerCase().replace(/^./, (c) => c.toUpperCase()) }))

const MONEY_KEYS = /amount|difference|expected|received|outstanding|fee|tax|refund|volume|exposure/i
const DATE_KEYS = /date|detected_at|generated_at/i
const COUNT_METRICS = new Set([
  'Total transactions processed',
  'Successfully matched',
  'Unmatched transactions',
  'Discrepancies detected',
])
const MONEY_METRICS = new Set([
  'Expected settlement amount',
  'Received settlement amount',
  'Outstanding amount',
  'Total refunds',
  'Total processing fees',
])

function renderCell(key, value, row = {}) {
  if (value === null || value === undefined || value === '') return '—'
  if (key === 'status' || key === 'investigation_status') return <StatusBadge status={value} />
  if (DATE_KEYS.test(key)) return <span className="text-xs text-ink-500">{formatDateTime(value)}</span>
  if (key === 'value' && COUNT_METRICS.has(row.metric)) {
    return <span className="tabular-nums text-ink-800">{formatNumber(Math.round(Number(value) || 0))}</span>
  }
  if (key === 'value' && MONEY_METRICS.has(row.metric)) {
    return <span className="tabular-nums text-ink-800">{formatCurrency(value)}</span>
  }
  if (MONEY_KEYS.test(key) && !Number.isNaN(Number(value))) {
    return <span className="tabular-nums text-ink-800">{formatCurrency(value)}</span>
  }
  return <span className="text-sm text-ink-700">{String(value)}</span>
}

export default function Reports() {
  const [kind, setKind] = useState('summary')
  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo] = useState('')
  const [status, setStatus] = useState('')
  const [gateway, setGateway] = useState('')
  const [gateways, setGateways] = useState([])
  const [summary, setSummary] = useState(null)
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [exporting, setExporting] = useState('')
  const toast = useToast()

  const params = {
    date_from: dateFrom ? `${dateFrom}T00:00:00` : undefined,
    date_to: dateTo ? `${dateTo}T23:59:59` : undefined,
    status: status || undefined,
    gateway: gateway || undefined,
  }

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const [summaryData, rowData, gatewayData] = await Promise.all([
        fetchReportSummary(params),
        fetchReportRows({ kind, ...params }),
        fetchGatewayPerformance(),
      ])
      setSummary(summaryData)
      setRows(rowData)
      setGateways(gatewayData.gateways || [])
    } catch (error) {
      toast.error('Could not generate the report', error.normalizedMessage)
    } finally {
      setLoading(false)
    }
  }, [kind, dateFrom, dateTo, status, gateway, toast])

  useEffect(() => {
    load()
  }, [load])

  const handleExport = async (format) => {
    setExporting(format)
    try {
      await downloadReport(kind, format, params)
      toast.success(`${format.toUpperCase()} report downloaded`, `${KINDS.find((item) => item.value === kind)?.label} with the selected filters.`)
    } catch (error) {
      toast.error('Export failed', error.normalizedMessage)
    } finally {
      setExporting('')
    }
  }

  const columns = rows.length
    ? Object.keys(rows[0]).map((key) => ({
        key,
        header: key.replaceAll('_', ' ').replace(/\b\w/g, (character) => character.toUpperCase()),
        align: key === 'value' || MONEY_KEYS.test(key) ? 'right' : 'left',
        render: (row) => renderCell(key, row[key], row),
      }))
    : []

  const resetFilters = () => {
    setDateFrom('')
    setDateTo('')
    setStatus('')
    setGateway('')
  }

  const hasFilters = Boolean(dateFrom || dateTo || status || gateway)

  return (
    <div>
      <PageHeader
        eyebrow="Intelligence"
        title="Financial Reports"
        description="Build a report from the latest reconciliation run and export it for your records."
        actions={
          <>
            <Button icon={RefreshCw} onClick={load} loading={loading}>Refresh</Button>
            <Button icon={Download} loading={exporting === 'csv'} onClick={() => handleExport('csv')}>Export CSV</Button>
            <Button variant="accent" icon={FileText} loading={exporting === 'pdf'} onClick={() => handleExport('pdf')}>
              Export PDF
            </Button>
          </>
        }
      />

      <div className="card mb-5 p-4">
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-5">
          <Select label="Report type" value={kind} onChange={(event) => setKind(event.target.value)} options={KINDS} />
          <Select
            label="Result status"
            value={status}
            onChange={(event) => setStatus(event.target.value)}
            options={STATUS_OPTIONS}
            placeholder="All statuses"
          />
          <Select
            label="Gateway"
            value={gateway}
            onChange={(event) => setGateway(event.target.value)}
            options={gateways.map((item) => item.gateway)}
            placeholder="All gateways"
          />
          <Input label="From date" type="date" value={dateFrom} onChange={(event) => setDateFrom(event.target.value)} />
          <Input label="To date" type="date" value={dateTo} onChange={(event) => setDateTo(event.target.value)} />
        </div>
        <div className="mt-3 flex items-center justify-between gap-3 border-t border-line pt-3">
          <p className="flex items-center gap-1.5 text-xs text-ink-400">
            <TableProperties className="h-3.5 w-3.5" /> {formatNumber(rows.length)} rows in this report
          </p>
          {hasFilters && <Button variant="ghost" size="sm" onClick={resetFilters}>Clear filters</Button>}
        </div>
      </div>

      {loading ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {[0, 1, 2, 3].map((item) => (
            <div key={item} className="card p-5">
              <div className="skeleton h-3 w-24" />
              <div className="skeleton mt-5 h-7 w-32" />
            </div>
          ))}
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <KpiCard label="Transactions" value={summary?.total_transactions ?? 0} icon={TableProperties} tone="accent" />
          <KpiCard label="Matched" value={summary?.total_matched ?? 0} icon={FileText} tone="success" />
          <KpiCard label="Unmatched" value={summary?.total_unmatched ?? 0} icon={FileText} tone="danger" />
          <KpiCard label="Discrepancies" value={summary?.total_discrepancies ?? 0} icon={FileText} tone="warning" />
        </div>
      )}

      <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
        {[
          ['Expected settlement', summary?.total_expected_settlement],
          ['Received settlement', summary?.total_received_settlement],
          ['Outstanding', summary?.total_outstanding],
          ['Refunds', summary?.total_refunds],
          ['Processing fees', summary?.total_processing_fees],
        ].map(([label, value]) => (
          <Card key={label} className="min-w-0 p-4">
            <p className="truncate text-[11px] font-semibold uppercase tracking-wide text-ink-500" title={label}>{label}</p>
            <p className="mt-2 whitespace-nowrap text-lg font-semibold tabular-nums text-ink-900">{formatCurrency(value ?? 0)}</p>
          </Card>
        ))}
      </div>

      <Card className="mt-5 overflow-hidden">
        <CardHeader title={KINDS.find((item) => item.value === kind)?.label} description="Derived from persisted reconciliation records." />
        <DataTable
          columns={columns}
          rows={rows}
          loading={loading}
          compact
          rowKey={(row) => row.discrepancy_id || row.settlement_id || row.transaction_id || row.date || row.metric}
          emptyTitle="No rows in this report"
          emptyDescription="Try widening the date range or clearing the status filter."
        />
      </Card>
    </div>
  )
}
