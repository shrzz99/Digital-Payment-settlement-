import { useCallback, useEffect, useState } from 'react'
import { RefundAnalyticsChart } from '../components/charts/AnalyticsCharts'
import ResourcePage from '../components/data/ResourcePage'
import DetailRow from '../components/data/DetailRow'
import DetailSection from '../components/data/DetailSection'
import { StatusBadge } from '../components/ui/Badge'
import { Card } from '../components/ui/Card'
import Input from '../components/ui/Input'
import RefText from '../components/ui/RefText'
import Select from '../components/ui/Select'
import { useToast } from '../context/ToastContext'
import { fetchGatewayPerformance } from '../api/dashboard'
import { createRefund, downloadRefunds, fetchRefund, fetchRefundAnalytics, fetchRefunds, importRefunds } from '../api/refunds'
import { formatCurrency, formatDateTime, formatNumber, formatPercent, localDateTimeInput } from '../utils/format'

const STATUS_OPTIONS = [
  { value: 'COMPLETED', label: 'Completed' },
  { value: 'PENDING', label: 'Pending' },
  { value: 'FAILED', label: 'Failed' },
]

const columns = [
  {
    key: 'refund_id',
    header: 'Refund ID',
    sortable: true,
    render: (row) => <RefText value={row.refund_id} strong />,
  },
  {
    key: 'original_transaction_id',
    header: 'Original transaction',
    render: (row) => <RefText value={row.original_transaction_id} />,
  },
  { key: 'order_id', header: 'Order', sortable: true, render: (row) => <RefText value={row.order_id} /> },
  {
    key: 'amount',
    header: 'Refund amount',
    sortable: true,
    align: 'right',
    render: (row) => <span className="font-semibold tabular-nums text-ink-900">{formatCurrency(row.amount)}</span>,
  },
  {
    key: 'refund_date',
    header: 'Refund date',
    sortable: true,
    render: (row) => <span className="text-xs text-ink-500">{formatDateTime(row.refund_date)}</span>,
  },
  {
    key: 'status',
    header: 'Status',
    sortable: true,
    render: (row) => <StatusBadge status={row.status} />,
  },
]

const formFields = [
  { name: 'refund_id', label: 'Refund ID', required: true, placeholder: 'RFD-10001' },
  { name: 'original_transaction_id', label: 'Original transaction ID', required: true, placeholder: 'TXN-10001' },
  { name: 'order_id', label: 'Order ID', required: true, placeholder: 'ORD-10001' },
  { name: 'amount', label: 'Refund amount (INR)', type: 'number', step: '0.01', min: '0.01', required: true },
  { name: 'refund_date', label: 'Refund date', type: 'datetime-local', required: true },
  { name: 'refund_reference', label: 'Refund reference', required: true, placeholder: 'RF-10001' },
  { name: 'status', label: 'Status', type: 'select', options: STATUS_OPTIONS.map((option) => option.value) },
]

function RefundDetail({ refund }) {
  return (
    <DetailSection title="Refund record">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <DetailRow label="Refund ID" value={<span className="font-mono text-xs">{refund.refund_id}</span>} />
        <DetailRow label="Original transaction" value={<span className="font-mono text-xs">{refund.original_transaction_id}</span>} />
        <DetailRow label="Order ID" value={<span className="font-mono text-xs">{refund.order_id}</span>} />
        <DetailRow label="Amount" value={formatCurrency(refund.amount)} />
        <DetailRow label="Refund date" value={formatDateTime(refund.refund_date)} />
        <DetailRow label="Status" value={<StatusBadge status={refund.status} />} />
        <DetailRow label="Refund reference" value={<span className="font-mono text-xs">{refund.refund_reference}</span>} />
      </div>
      <p className="mt-4 text-xs leading-relaxed text-ink-500">
        Completed refunds reduce the retained capture amount before fees are calculated and are compared against refunds
        recorded in bank settlement files.
      </p>
    </DetailSection>
  )
}

function RefundAnalyticsPanel() {
  const toast = useToast()
  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo] = useState('')
  const [gateway, setGateway] = useState('')
  const [gateways, setGateways] = useState([])
  const [analytics, setAnalytics] = useState(null)
  const [loading, setLoading] = useState(true)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const params = {
        date_from: dateFrom ? `${dateFrom}T00:00:00` : undefined,
        date_to: dateTo ? `${dateTo}T23:59:59` : undefined,
        gateway: gateway || undefined,
      }
      const [data, gatewayData] = await Promise.all([fetchRefundAnalytics(params), fetchGatewayPerformance()])
      setAnalytics(data)
      setGateways(gatewayData.gateways || [])
    } catch (error) {
      toast.error('Could not load refund analytics', error.normalizedMessage)
    } finally {
      setLoading(false)
    }
  }, [dateFrom, dateTo, gateway, toast])

  useEffect(() => {
    load()
  }, [load])

  return (
    <Card className="mb-5 p-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-sm font-semibold text-ink-900">Refund analytics</h3>
          <p className="mt-1 text-xs leading-relaxed text-ink-500">
            Monthly refund activity from persisted records. Refund rate = completed refund amount ÷ successful captured volume.
          </p>
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <Input
            type="date"
            aria-label="Refund analytics start date"
            value={dateFrom}
            max={dateTo || undefined}
            onChange={(event) => setDateFrom(event.target.value)}
            className="!h-9 !w-[132px] !text-xs"
          />
          <Input
            type="date"
            aria-label="Refund analytics end date"
            value={dateTo}
            min={dateFrom || undefined}
            onChange={(event) => setDateTo(event.target.value)}
            className="!h-9 !w-[132px] !text-xs"
          />
          <Select
            aria-label="Refund analytics gateway"
            value={gateway}
            onChange={(event) => setGateway(event.target.value)}
            options={gateways.map((item) => item.gateway)}
            placeholder="All gateways"
            className="!h-9 !w-40 !text-xs"
          />
        </div>
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        {[
          ['Total refunds', formatNumber(analytics?.total_refunds || 0)],
          ['Completed amount', formatCurrency(analytics?.refund_amount || 0)],
          ['Completed', formatNumber(analytics?.completed || 0)],
          ['Pending / failed', `${formatNumber(analytics?.pending || 0)} / ${formatNumber(analytics?.failed || 0)}`],
          ['Refund rate', formatPercent(analytics?.refund_rate || 0, 2)],
        ].map(([label, value]) => (
          <div key={label} className="rounded-xl border border-line bg-slate-50/60 px-3 py-2.5">
            <p className="truncate text-[11px] font-semibold uppercase tracking-wide text-ink-500">{label}</p>
            <p className="mt-1 whitespace-nowrap text-base font-semibold tabular-nums text-ink-900">{value}</p>
          </div>
        ))}
      </div>

      <div className="mt-4 h-[240px]">
        {loading ? (
          <div className="skeleton h-full w-full" />
        ) : (
          <RefundAnalyticsChart data={analytics?.points || []} />
        )}
      </div>
    </Card>
  )
}

export default function Refunds() {
  return (
    <>
      <RefundAnalyticsPanel />
      <ResourcePage
      eyebrow="Source data"
      title="Refund Management"
      description="Refund instructions and gateway confirmations that adjust the expected settlement amount."
      fetchList={fetchRefunds}
      fetchDetail={fetchRefund}
      createRecord={createRefund}
      importRecords={importRefunds}
      downloadRecords={downloadRefunds}
      sampleFile="refunds.csv"
      recordLabel="Refund"
      statusParam="refund_status"
      statusOptions={STATUS_OPTIONS}
      defaultSortBy="refund_date"
      columns={columns}
      formFields={formFields}
      defaultForm={{ refund_date: localDateTimeInput(), status: 'COMPLETED' }}
      renderDetail={(refund) => <RefundDetail refund={refund} />}
      />
    </>
  )
}
