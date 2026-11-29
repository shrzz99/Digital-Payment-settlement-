import ResourcePage from '../components/data/ResourcePage'
import DetailRow from '../components/data/DetailRow'
import DetailSection from '../components/data/DetailSection'
import { StatusBadge } from '../components/ui/Badge'
import RefText from '../components/ui/RefText'
import {
  createSettlement,
  downloadSettlements,
  fetchSettlementGroup,
  fetchSettlements,
  importSettlements,
} from '../api/settlements'
import { formatCurrency, formatDateTime, localDateTimeInput } from '../utils/format'

const STATUS_OPTIONS = [
  { value: 'SETTLED', label: 'Settled' },
  { value: 'PENDING', label: 'Pending' },
  { value: 'FAILED', label: 'Failed' },
]

const columns = [
  {
    key: 'settlement_id',
    header: 'Settlement ID',
    sortable: true,
    render: (row) => <RefText value={row.settlement_id} strong />,
  },
  {
    key: 'gateway_reference_id',
    header: 'Gateway reference',
    sortable: true,
    render: (row) => <RefText value={row.gateway_reference_id} />,
  },
  {
    key: 'bank_reference_id',
    header: 'Bank reference',
    render: (row) => <RefText value={row.bank_reference_id} />,
  },
  {
    key: 'settlement_date',
    header: 'Date',
    sortable: true,
    render: (row) => <span className="text-xs text-ink-500">{formatDateTime(row.settlement_date)}</span>,
  },
  {
    key: 'gross_amount',
    header: 'Gross',
    sortable: true,
    align: 'right',
    render: (row) => <span className="tabular-nums text-ink-700">{formatCurrency(row.gross_amount)}</span>,
  },
  {
    key: 'processing_fee',
    header: 'Fee',
    align: 'right',
    render: (row) => <span className="tabular-nums text-ink-500">{formatCurrency(row.processing_fee)}</span>,
  },
  {
    key: 'net_amount',
    header: 'Net',
    sortable: true,
    align: 'right',
    render: (row) => <span className="font-semibold tabular-nums text-ink-900">{formatCurrency(row.net_amount)}</span>,
  },
  { key: 'status', header: 'Status', sortable: true, render: (row) => <StatusBadge status={row.status} /> },
]

const formFields = [
  { name: 'settlement_id', label: 'Settlement ID', required: true, placeholder: 'STL-10001' },
  { name: 'gateway_reference_id', label: 'Gateway reference', required: true, placeholder: 'GW-10001' },
  { name: 'bank_reference_id', label: 'Bank reference', required: true, placeholder: 'BANK-10001' },
  { name: 'settlement_date', label: 'Settlement date', type: 'datetime-local', required: true },
  { name: 'gross_amount', label: 'Gross amount (INR)', type: 'number', step: '0.01', min: '0', required: true },
  { name: 'processing_fee', label: 'Processing fee (INR)', type: 'number', step: '0.01', min: '0', required: true },
  { name: 'tax_on_processing_fee', label: 'Tax on fee (INR)', type: 'number', step: '0.01', min: '0', required: true },
  { name: 'net_amount', label: 'Net amount (INR)', type: 'number', step: '0.01', min: '0', required: true },
  { name: 'status', label: 'Status', type: 'select', options: STATUS_OPTIONS.map((option) => option.value), wide: true },
]

function SettlementDetail({ payload }) {
  const { gateway_reference_id, split_settlement, leg_count, settlements, totals } = payload
  return (
    <div className="space-y-4">
      <DetailSection
        title={split_settlement ? `Split settlement · ${leg_count} legs` : 'Single settlement'}
        description={`All legs share gateway reference ${gateway_reference_id}.`}
      >
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <DetailRow label="Gross total" value={formatCurrency(totals.gross_amount)} />
          <DetailRow label="Processing fees" value={formatCurrency(totals.processing_fee)} />
          <DetailRow label="Tax" value={formatCurrency(totals.tax)} />
          <DetailRow label="Net total" value={formatCurrency(totals.net_amount)} />
        </div>
        <p className="mt-4 text-[11px] text-ink-500">
          Gross − fees − tax = <span className="font-semibold text-ink-700">{formatCurrency(totals.declared_net_check)}</span>
        </p>
      </DetailSection>

      <DetailSection title="Settlement legs">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[600px] text-left text-xs">
            <thead className="text-[10px] uppercase tracking-wide text-ink-400">
              <tr className="border-b border-line">
                <th className="py-2">Settlement</th>
                <th className="py-2">Bank reference</th>
                <th className="py-2">Date</th>
                <th className="py-2 text-right">Gross</th>
                <th className="py-2 text-right">Net</th>
                <th className="py-2">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line/70">
              {settlements.map((item) => (
                <tr key={item.id}>
                  <td className="py-2.5 font-mono text-ink-900">{item.settlement_id}</td>
                  <td className="py-2.5 font-mono text-ink-500">{item.bank_reference_id}</td>
                  <td className="py-2.5 text-ink-500">{formatDateTime(item.settlement_date)}</td>
                  <td className="py-2.5 text-right tabular-nums">{formatCurrency(item.gross_amount)}</td>
                  <td className="py-2.5 text-right font-semibold tabular-nums">{formatCurrency(item.net_amount)}</td>
                  <td className="py-2.5"><StatusBadge status={item.status} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </DetailSection>
    </div>
  )
}

export default function Settlements() {
  return (
    <ResourcePage
      eyebrow="Source data"
      title="Bank Settlements"
      description="Bank credits received from gateways, including fees, taxes, retries and split settlements."
      fetchList={fetchSettlements}
      fetchDetail={fetchSettlementGroup}
      createRecord={createSettlement}
      importRecords={importSettlements}
      downloadRecords={downloadSettlements}
      sampleFile="bank_settlements.csv"
      recordLabel="Settlement"
      statusParam="settlement_status"
      statusOptions={STATUS_OPTIONS}
      defaultSortBy="settlement_date"
      columns={columns}
      formFields={formFields}
      defaultForm={{ settlement_date: localDateTimeInput(), status: 'SETTLED', processing_fee: '0', tax_on_processing_fee: '0' }}
      renderDetail={(payload) => <SettlementDetail payload={payload} />}
    />
  )
}
