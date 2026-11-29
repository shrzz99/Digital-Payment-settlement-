import { useRef, useState } from 'react'
import { CheckCircle2, Download, FileSpreadsheet, UploadCloud, XCircle } from 'lucide-react'
import Modal from '../ui/Modal'
import Button from '../ui/Button'
import { useToast } from '../../context/ToastContext'

function downloadRejected(errors) {
  const header = ['row', 'identifier', 'reason']
  const escape = (value) => `"${String(value ?? '').replaceAll('"', '""')}"`
  const lines = [header.join(','), ...errors.map((error) => [error.row, error.identifier, error.reason].map(escape).join(','))]
  const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = 'rejected_records.csv'
  link.click()
  URL.revokeObjectURL(url)
}

export default function ImportModal({
  open,
  onClose,
  title = 'Import CSV',
  description,
  sampleFile,
  importFn,
  onImported,
}) {
  const [file, setFile] = useState(null)
  const [summary, setSummary] = useState(null)
  const [loading, setLoading] = useState(false)
  const [dragging, setDragging] = useState(false)
  const inputRef = useRef(null)
  const toast = useToast()

  const reset = () => {
    setFile(null)
    setSummary(null)
    if (inputRef.current) inputRef.current.value = ''
  }

  const close = () => {
    reset()
    onClose?.()
  }

  const handleImport = async () => {
    if (!file) {
      toast.warning('Choose a CSV file', 'Select a .csv file before importing.')
      return
    }
    setLoading(true)
    try {
      const result = await importFn(file)
      setSummary(result)
      toast.success('Import finished', result.message)
      onImported?.(result)
    } catch (error) {
      toast.error('Import failed', error.normalizedMessage || 'The file could not be processed.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <Modal
      open={open}
      onClose={close}
      title={title}
      description={description || 'Upload a UTF-8 encoded CSV file. Invalid and duplicate rows are reported without affecting valid rows.'}
      size="md"
      footer={
        <>
          {summary?.errors?.length > 0 && (
            <Button onClick={() => downloadRejected(summary.errors)} icon={Download}>
              Download error report
            </Button>
          )}
          <div className="ml-auto flex gap-2">
            <Button onClick={close}>Close</Button>
            <Button variant="accent" onClick={handleImport} loading={loading} disabled={!file}>
              Import rows
            </Button>
          </div>
        </>
      }
    >
      <div
        onDragOver={(event) => {
          event.preventDefault()
          setDragging(true)
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(event) => {
          event.preventDefault()
          setDragging(false)
          const dropped = event.dataTransfer.files?.[0]
          if (dropped) setFile(dropped)
        }}
        onClick={() => inputRef.current?.click()}
        className={`cursor-pointer rounded-xl border border-dashed px-6 py-8 text-center transition-colors ${dragging ? 'border-accent-500 bg-accent-50' : 'border-slate-300 bg-slate-50/60 hover:border-accent-300 hover:bg-slate-50'}`}
      >
        <input
          ref={inputRef}
          type="file"
          accept=".csv,text/csv"
          className="hidden"
          onChange={(event) => setFile(event.target.files?.[0] || null)}
        />
        <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl bg-white text-accent-600 shadow-sm">
          {file ? <FileSpreadsheet className="h-5 w-5" /> : <UploadCloud className="h-5 w-5" />}
        </div>
        <p className="mt-3 text-sm font-semibold text-ink-900">{file ? file.name : 'Click to choose a CSV file'}</p>
        <p className="mt-1 text-xs text-ink-500">{file ? `${(file.size / 1024).toFixed(1)} KB · ready to import` : 'or drag and drop it here · max 5 MB'}</p>
      </div>

      {sampleFile && (
        <div className="mt-4 flex items-center justify-between rounded-lg border border-line bg-white px-3.5 py-2.5">
          <div className="flex items-center gap-2 text-xs text-ink-500">
            <FileSpreadsheet className="h-4 w-4 text-ink-400" />
            Need the correct format?
          </div>
          <a href={`/samples/${sampleFile}`} download className="focus-ring rounded text-xs font-semibold text-accent-600 hover:text-accent-700">
            Download sample CSV
          </a>
        </div>
      )}

      {summary && (
        <div className="mt-5 space-y-3">
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            {[
              ['Total rows', summary.total_rows],
              ['Imported', summary.imported_rows],
              ['Rejected', summary.rejected_rows],
              ['Duplicates', summary.duplicate_rows],
            ].map(([label, value]) => (
              <div key={label} className="rounded-lg border border-line bg-white px-3 py-2.5">
                <p className="text-[10px] font-semibold uppercase tracking-wide text-ink-400">{label}</p>
                <p className="mt-1 text-lg font-semibold text-ink-900 tabular-nums">{value}</p>
              </div>
            ))}
          </div>
          {summary.errors?.length > 0 ? (
            <div className="max-h-52 overflow-y-auto rounded-lg border border-danger-bg bg-danger-bg/40">
              {summary.errors.slice(0, 30).map((error, index) => (
                <div key={`${error.row}-${index}`} className="flex items-start gap-2 border-b border-danger-bg px-3 py-2 last:border-0">
                  <XCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-danger-text" />
                  <p className="text-xs text-ink-700">
                    <span className="font-semibold">Row {error.row || '—'}:</span> {error.reason}
                  </p>
                </div>
              ))}
            </div>
          ) : (
            <div className="flex items-center gap-2 rounded-lg bg-success-bg px-3 py-2.5 text-xs font-medium text-success-text">
              <CheckCircle2 className="h-4 w-4" /> Every row passed validation and was imported.
            </div>
          )}
        </div>
      )}
    </Modal>
  )
}
