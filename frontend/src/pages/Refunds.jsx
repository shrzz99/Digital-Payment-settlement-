import ResourcePage from '../components/data/ResourcePage'
import DetailRow from '../components/data/DetailRow'
import DetailSection from '../components/data/DetailSection'
import { StatusBadge } from '../components/ui/Badge'
import RefText from '../components/ui/RefText'
import { createRefund, downloadRefunds, fetchRefund, fetchRefunds, importRefunds } from '../api/refunds'
import { formatCurrency, formatDateTime, localDateTimeInput } from '../utils/format'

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

export default function Refunds() {
  return (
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
  )
}
