import ResourcePage from '../components/data/ResourcePage'
import DetailRow from '../components/data/DetailRow'
import DetailSection from '../components/data/DetailSection'
import { StatusBadge } from '../components/ui/Badge'
import RefText from '../components/ui/RefText'
import { createOrder, downloadOrders, fetchOrder, fetchOrders, importOrders } from '../api/orders'
import { formatCurrency, formatDateTime, localDateTimeInput } from '../utils/format'

const STATUS_OPTIONS = ['PENDING', 'PAID', 'FAILED', 'REFUNDED'].map((value) => ({
  value,
  label: value.replaceAll('_', ' ').toLowerCase().replace(/^./, (character) => character.toUpperCase()),
}))

const METHOD_OPTIONS = ['UPI', 'CARD', 'NETBANKING', 'WALLET']

const columns = [
  {
    key: 'order_id',
    header: 'Order ID',
    sortable: true,
    render: (row) => <RefText value={row.order_id} strong />,
  },
  { key: 'customer_id', header: 'Customer', sortable: true },
  {
    key: 'order_date',
    header: 'Order date',
    sortable: true,
    render: (row) => <span className="text-xs text-ink-500">{formatDateTime(row.order_date)}</span>,
  },
  {
    key: 'order_amount',
    header: 'Amount',
    sortable: true,
    align: 'right',
    render: (row) => <span className="font-semibold tabular-nums text-ink-900">{formatCurrency(row.order_amount)}</span>,
  },
  { key: 'payment_method', header: 'Method', render: (row) => <span className="text-xs text-ink-500">{row.payment_method}</span> },
  {
    key: 'payment_status',
    header: 'Status',
    sortable: true,
    render: (row) => <StatusBadge status={row.payment_status} />,
  },
]

const formFields = [
  { name: 'order_id', label: 'Order ID', required: true, placeholder: 'ORD-10001' },
  { name: 'customer_id', label: 'Customer ID', required: true, placeholder: 'CUST-001' },
  { name: 'order_date', label: 'Order date', type: 'datetime-local', required: true },
  { name: 'order_amount', label: 'Order amount (INR)', type: 'number', step: '0.01', min: '0.01', required: true },
  { name: 'payment_status', label: 'Payment status', type: 'select', options: STATUS_OPTIONS.map((option) => option.value) },
  { name: 'payment_method', label: 'Payment method', type: 'select', options: METHOD_OPTIONS },
  { name: 'transaction_reference', label: 'Transaction reference', wide: true, placeholder: 'Optional gateway reference' },
]

function OrderDetail({ order }) {
  return (
    <div className="space-y-4">
      <DetailSection title="Order information">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <DetailRow label="Order ID" value={<span className="font-mono text-xs">{order.order_id}</span>} />
          <DetailRow label="Customer ID" value={order.customer_id} />
          <DetailRow label="Order date" value={formatDateTime(order.order_date)} />
          <DetailRow label="Order amount" value={formatCurrency(order.order_amount)} />
          <DetailRow label="Payment method" value={order.payment_method} />
          <DetailRow label="Status" value={<StatusBadge status={order.payment_status} />} />
          <DetailRow
            label="Gateway reference"
            value={<span className="font-mono text-xs">{order.transaction_reference || '—'}</span>}
          />
        </div>
      </DetailSection>
      <p className="text-xs leading-relaxed text-ink-500">
        This order is matched against gateway captures by order reference and validated by amount and date during reconciliation.
      </p>
    </div>
  )
}

export default function Orders() {
  return (
    <ResourcePage
      eyebrow="Source data"
      title="Merchant Orders"
      description="Orders placed by customers. These amounts are the expected side of every reconciliation."
      fetchList={fetchOrders}
      fetchDetail={fetchOrder}
      createRecord={createOrder}
      importRecords={importOrders}
      downloadRecords={downloadOrders}
      sampleFile="merchant_orders.csv"
      recordLabel="Order"
      statusParam="payment_status"
      statusOptions={STATUS_OPTIONS}
      defaultSortBy="order_date"
      columns={columns}
      formFields={formFields}
      defaultForm={{ order_date: localDateTimeInput(), payment_status: 'PENDING', payment_method: 'UPI' }}
      renderDetail={(order) => <OrderDetail order={order} />}
    />
  )
}
