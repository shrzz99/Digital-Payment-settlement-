import { Link } from 'react-router-dom'
import ResourcePage from '../components/data/ResourcePage'
import DetailRow from '../components/data/DetailRow'
import DetailSection from '../components/data/DetailSection'
import { StatusBadge } from '../components/ui/Badge'
import RefText from '../components/ui/RefText'
import {
  createPayment,
  downloadPayments,
  fetchPaymentReconciliation,
  fetchPayments,
  importPayments,
} from '../api/payments'
import { formatCurrency, formatDateTime, localDateTimeInput } from '../utils/format'

const STATUS_OPTIONS = [
  { value: 'SUCCESS', label: 'Success' },
  { value: 'PENDING', label: 'Pending' },
  { value: 'FAILED', label: 'Failed' },
  { value: 'REFUNDED', label: 'Refunded' },
]

const GATEWAY_OPTIONS = [
  { value: 'RazorPay', label: 'RazorPay' },
  { value: 'Stripe', label: 'Stripe' },
  { value: 'PayU', label: 'PayU' },
]

const columns = [
  {
    key: 'transaction_id',
    header: 'Transaction ID',
    sortable: true,
    render: (row) => <RefText value={row.transaction_id} strong />,
  },
  { key: 'order_id', header: 'Order', sortable: true, render: (row) => <RefText value={row.order_id} /> },
  {
    key: 'gateway_reference_id',
    header: 'Gateway reference',
    render: (row) => <RefText value={row.gateway_reference_id} />,
  },
  {
    key: 'amount',
    header: 'Captured',
    sortable: true,
    align: 'right',
    render: (row) => <span className="font-semibold tabular-nums text-ink-900">{formatCurrency(row.amount)}</span>,
  },
  {
    key: 'transaction_date',
    header: 'Date',
    sortable: true,
    render: (row) => <span className="text-xs text-ink-500">{formatDateTime(row.transaction_date)}</span>,
  },
  {
    key: 'gateway_name',
    header: 'Gateway',
    render: (row) => <span className="text-xs text-ink-500">{row.gateway_name}</span>,
  },
  {
    key: 'attempt_number',
    header: 'Attempt',
    sortable: true,
    align: 'center',
    render: (row) => <span className="tabular-nums text-ink-500">{row.attempt_number}</span>,
  },
  { key: 'status', header: 'Status', sortable: true, render: (row) => <StatusBadge status={row.status} /> },
]

const formFields = [
  { name: 'transaction_id', label: 'Transaction ID', required: true, placeholder: 'TXN-10001' },
  { name: 'order_id', label: 'Order ID', required: true, placeholder: 'ORD-10001' },
  { name: 'gateway_reference_id', label: 'Gateway reference', required: true, placeholder: 'GW-10001' },
  { name: 'amount', label: 'Captured amount (INR)', type: 'number', step: '0.01', min: '0.01', required: true },
  { name: 'transaction_date', label: 'Transaction date', type: 'datetime-local', required: true },
  { name: 'status', label: 'Status', type: 'select', options: STATUS_OPTIONS.map((option) => option.value) },
  { name: 'gateway_name', label: 'Gateway', type: 'select', options: GATEWAY_OPTIONS.map((option) => option.value) },
  { name: 'attempt_number', label: 'Attempt number', type: 'number', min: '1', max: '99', required: true },
]

function PaymentDetail({ payload }) {
  const { payment, result, discrepancies } = payload
  return (
    <div className="space-y-4">
      <DetailSection title="Gateway capture">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <DetailRow label="Transaction ID" value={<span className="font-mono text-xs">{payment.transaction_id}</span>} />
          <DetailRow label="Order ID" value={<span className="font-mono text-xs">{payment.order_id}</span>} />
          <DetailRow label="Gateway reference" value={<span className="font-mono text-xs">{payment.gateway_reference_id}</span>} />
          <DetailRow label="Captured amount" value={formatCurrency(payment.amount)} />
          <DetailRow label="Transaction date" value={formatDateTime(payment.transaction_date)} />
          <DetailRow label="Gateway" value={payment.gateway_name} />
          <DetailRow label="Attempt" value={payment.attempt_number} />
          <DetailRow label="Status" value={<StatusBadge status={payment.status} />} />
        </div>
      </DetailSection>

      <DetailSection title="Latest reconciliation result" description="Derived from the most recent persisted run.">
        {result ? (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <DetailRow label="Result status" value={<StatusBadge status={result.status} />} />
            <DetailRow label="Expected" value={formatCurrency(result.expected_amount)} />
            <DetailRow label="Received" value={formatCurrency(result.received_amount)} />
            <DetailRow label="Difference" value={formatCurrency(result.difference)} />
            <DetailRow
              label="Reason"
              value={result.discrepancy_reason || 'No discrepancy detected.'}
              className="sm:col-span-2"
            />
          </div>
        ) : (
          <p className="text-xs text-ink-500">This transaction was not part of the latest reconciliation run.</p>
        )}
      </DetailSection>

      {discrepancies?.length > 0 && (
        <DetailSection title="Explanation log">
          <div className="space-y-2">
            {discrepancies.map((item) => (
              <div key={item.id} className="rounded-lg border border-line bg-white px-3 py-2.5">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-xs font-semibold text-ink-900">{item.discrepancy_type.replaceAll('_', ' ')}</span>
                  <span className="text-xs font-semibold tabular-nums text-danger-text">{formatCurrency(item.difference)}</span>
                </div>
                <p className="mt-1 text-xs leading-relaxed text-ink-500">{item.explanation}</p>
              </div>
            ))}
          </div>
        </DetailSection>
      )}

      <Link
        to={`/reconciliation?search=${encodeURIComponent(payment.transaction_id)}`}
        className="focus-ring inline-flex rounded-lg text-xs font-semibold text-accent-600 hover:text-accent-700"
      >
        Inspect in reconciliation center →
      </Link>
    </div>
  )
}

export default function Payments() {
  return (
    <ResourcePage
      eyebrow="Source data"
      title="Payment Transactions"
      description="Gateway captures, retries and failed attempts exported by the payment provider."
      fetchList={fetchPayments}
      fetchDetail={fetchPaymentReconciliation}
      createRecord={createPayment}
      importRecords={importPayments}
      downloadRecords={downloadPayments}
      sampleFile="payment_transactions.csv"
      recordLabel="Payment"
      statusParam="payment_status"
      statusOptions={STATUS_OPTIONS}
      extraFilters={[{ key: 'gateway_name', label: 'Gateway', options: GATEWAY_OPTIONS }]}
      defaultSortBy="transaction_date"
      columns={columns}
      formFields={formFields}
      defaultForm={{
        transaction_date: localDateTimeInput(),
        status: 'SUCCESS',
        gateway_name: 'RazorPay',
        attempt_number: '1',
      }}
      renderDetail={(payload) => <PaymentDetail payload={payload} />}
    />
  )
}
