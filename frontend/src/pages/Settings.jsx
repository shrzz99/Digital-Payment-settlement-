import { useCallback, useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Calculator, CalendarClock, Coins, Play, RotateCcw, Save, ShieldCheck } from 'lucide-react'
import Button from '../components/ui/Button'
import { Card, CardHeader } from '../components/ui/Card'
import Input from '../components/ui/Input'
import PageHeader from '../components/ui/PageHeader'
import { Skeleton } from '../components/ui/Skeleton'
import { runReconciliation } from '../api/reconciliation'
import { fetchReconciliationSettings, saveReconciliationSettings } from '../api/settings'
import { useToast } from '../context/ToastContext'
import { formatDateTime } from '../utils/format'

const EMPTY_FORM = {
  processing_fee_rate: '',
  fixed_fee: '',
  tax_rate: '',
  date_tolerance_days: '',
  amount_tolerance: '',
}

function toPercent(value) {
  return String(Number((Number(value || 0) * 100).toFixed(4)))
}

function RateCard({ icon: Icon, title, description }) {
  return (
    <div className="rounded-xl border border-line bg-slate-50/60 p-4">
      <div className="flex items-center gap-2.5">
        <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-white text-accent-600 shadow-sm">
          <Icon className="h-4 w-4" />
        </span>
        <p className="text-xs font-semibold text-ink-900">{title}</p>
      </div>
      <p className="mt-2 text-[11px] leading-relaxed text-ink-500">{description}</p>
    </div>
  )
}

export default function Settings() {
  const [form, setForm] = useState(EMPTY_FORM)
  const [saved, setSaved] = useState(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [running, setRunning] = useState(false)
  const navigate = useNavigate()
  const toast = useToast()

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const data = await fetchReconciliationSettings()
      setSaved(data)
      setForm({
        processing_fee_rate: toPercent(data.processing_fee_rate),
        fixed_fee: String(data.fixed_fee),
        tax_rate: toPercent(data.tax_rate),
        date_tolerance_days: String(data.date_tolerance_days),
        amount_tolerance: String(data.amount_tolerance),
      })
    } catch (error) {
      toast.error('Could not load settings', error.normalizedMessage)
    } finally {
      setLoading(false)
    }
  }, [toast])

  useEffect(() => {
    load()
  }, [load])

  const buildPayload = () => ({
    processing_fee_rate: String(Number(form.processing_fee_rate || 0) / 100),
    fixed_fee: String(form.fixed_fee || 0),
    tax_rate: String(Number(form.tax_rate || 0) / 100),
    date_tolerance_days: Number(form.date_tolerance_days || 0),
    amount_tolerance: String(form.amount_tolerance || 0),
  })

  const handleSave = async (event) => {
    event?.preventDefault()
    setSaving(true)
    try {
      const data = await saveReconciliationSettings(buildPayload())
      setSaved(data)
      toast.success('Settings saved', 'The new rules will apply to the next reconciliation run.')
    } catch (error) {
      toast.error('Could not save settings', error.normalizedMessage)
    } finally {
      setSaving(false)
    }
  }

  const handleSaveAndRun = async () => {
    setRunning(true)
    try {
      await saveReconciliationSettings(buildPayload())
      const response = await runReconciliation()
      toast.success('Reconciliation complete', `${response.summary.matched} matched, ${response.summary.discrepant} discrepant.`)
      navigate('/reconciliation')
    } catch (error) {
      toast.error('Could not save and rerun', error.normalizedMessage)
    } finally {
      setRunning(false)
    }
  }

  const updateField = (key) => (event) => setForm((current) => ({ ...current, [key]: event.target.value }))

  return (
    <div>
      <PageHeader
        eyebrow="System"
        title="Reconciliation Settings"
        description="Configure the fee, tax and tolerance rules applied by the matching engine."
        actions={
          <>
            <Button icon={RotateCcw} onClick={load} loading={loading}>Reload</Button>
            <Button variant="accent" icon={Play} loading={running} onClick={handleSaveAndRun}>Save & run</Button>
          </>
        }
      />

      <form id="settings-form" onSubmit={handleSave} className="grid gap-5 lg:grid-cols-3">
        <div className="card p-5 lg:col-span-2">
          <h3 className="text-sm font-semibold text-ink-900">Fee configuration</h3>
          <p className="mt-1 text-xs text-ink-500">
            Fees are calculated on the retained capture amount (captured minus completed refunds) using exact Decimal arithmetic.
          </p>
          <div className="mt-3 rounded-lg border border-line bg-slate-50/70 px-3 py-2 text-[11px] leading-relaxed text-ink-600">
            retained = captured − completed refunds → fee = retained × rate + fixed fee → tax = fee × GST → net = retained − fee − tax
          </div>
          {loading ? (
            <div className="mt-6 grid gap-x-5 gap-y-4 sm:grid-cols-2">
              {[0, 1, 2, 3, 4].map((item) => <Skeleton key={item} className="h-16 w-full" />)}
            </div>
          ) : (
            <div className="mt-6 grid gap-x-5 gap-y-4 sm:grid-cols-2">
              <Input
                label="Processing fee rate (%)"
                type="number"
                step="0.0001"
                min="0"
                max="100"
                value={form.processing_fee_rate}
                onChange={updateField('processing_fee_rate')}
                hint="Enter 1.8 for 1.8%. Applied to the retained amount."
              />
              <Input
                label="Fixed fee (INR)"
                type="number"
                step="0.01"
                min="0"
                value={form.fixed_fee}
                onChange={updateField('fixed_fee')}
                hint="Added once per retained settlement."
              />
              <Input
                label="Tax on processing fee (%)"
                type="number"
                step="0.0001"
                min="0"
                max="100"
                value={form.tax_rate}
                onChange={updateField('tax_rate')}
                hint="Enter 18 for 18% GST on the processing fee."
              />
              <Input
                label="Amount tolerance (INR)"
                type="number"
                step="0.01"
                min="0"
                value={form.amount_tolerance}
                onChange={updateField('amount_tolerance')}
                hint="Maximum rounding difference accepted as matched."
              />
              <Input
                label="Date tolerance (days)"
                type="number"
                step="1"
                min="0"
                max="90"
                value={form.date_tolerance_days}
                onChange={updateField('date_tolerance_days')}
                hint="Allowed gap between capture and settlement dates."
              />
            </div>
          )}
          <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
            <p className="text-[11px] text-ink-400">
              {saved?.updated_at ? `Last updated ${formatDateTime(saved.updated_at)}` : 'Using default configuration'}
            </p>
            <Button type="submit" variant="primary" icon={Save} loading={saving}>
              Save settings
            </Button>
          </div>
        </div>

        <div className="space-y-5">
          <Card>
            <CardHeader title="How matching works" description="Rules used on every run" />
            <div className="space-y-3 p-5">
              <RateCard
                icon={ShieldCheck}
                title="Reference first"
                description="An exact gateway reference match wins. Order references are checked against amount and date."
              />
              <RateCard
                icon={CalendarClock}
                title="Tolerances"
                description="Date and amount tolerances apply only to conservative fallback matches, never to exact references."
              />
              <RateCard
                icon={Coins}
                title="Net settlement"
                description="Expected net equals retained amount minus fee and tax. Gross, fee, tax and net are all checked."
              />
              <RateCard
                icon={Calculator}
                title="Decimal precision"
                description="Rates stay at full precision; only final money values are rounded to two decimal places."
              />
            </div>
          </Card>
        </div>
      </form>
    </div>
  )
}
