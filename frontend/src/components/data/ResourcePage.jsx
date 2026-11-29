import { useCallback, useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Download, Plus, RefreshCw, Search, Upload } from 'lucide-react'
import Button from '../ui/Button'
import DataTable from '../ui/DataTable'
import Input from '../ui/Input'
import Modal from '../ui/Modal'
import PageHeader from '../ui/PageHeader'
import Pagination from '../ui/Pagination'
import Select from '../ui/Select'
import { Skeleton } from '../ui/Skeleton'
import ImportModal from './ImportModal'
import { useToast } from '../../context/ToastContext'
import useDebounce from '../../hooks/useDebounce'

const PAGE_SIZE = 20

function compactParams(params) {
  return Object.fromEntries(
    Object.entries(params).filter(([, value]) => value !== '' && value !== null && value !== undefined),
  )
}

export default function ResourcePage({
  eyebrow,
  title,
  description,
  fetchList,
  fetchDetail,
  createRecord,
  importRecords,
  downloadRecords,
  sampleFile,
  recordLabel = 'Record',
  statusParam = 'payment_status',
  statusOptions = [],
  extraFilters = [],
  defaultSortBy = 'id',
  defaultSortDir = 'desc',
  columns = [],
  formFields = [],
  defaultForm = {},
  renderDetail,
}) {
  const [searchParams] = useSearchParams()
  const urlSearch = searchParams.get('search') || ''
  const [search, setSearch] = useState(urlSearch)
  const debouncedSearch = useDebounce(search, 300)
  const [status, setStatus] = useState('')
  const [extra, setExtra] = useState(() => Object.fromEntries(extraFilters.map((filter) => [filter.key, ''])))
  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo] = useState('')
  const [sortBy, setSortBy] = useState(defaultSortBy)
  const [sortDir, setSortDir] = useState(defaultSortDir)
  const [page, setPage] = useState(1)
  const [data, setData] = useState({ items: [], total: 0, pages: 1 })
  const [loading, setLoading] = useState(true)
  const [createOpen, setCreateOpen] = useState(false)
  const [importOpen, setImportOpen] = useState(false)
  const [form, setForm] = useState(() => ({ ...defaultForm }))
  const [submitting, setSubmitting] = useState(false)
  const [detail, setDetail] = useState(null)
  const [selectedRow, setSelectedRow] = useState(null)
  const [detailLoading, setDetailLoading] = useState(false)
  const toast = useToast()

  const extraKey = JSON.stringify(extra)

  useEffect(() => {
    setSearch(urlSearch)
    setPage(1)
  }, [urlSearch])

  useEffect(() => {
    setPage(1)
  }, [debouncedSearch, status, dateFrom, dateTo, extraKey])

  const listParams = useMemo(
    () =>
      compactParams({
        page,
        page_size: PAGE_SIZE,
        search: debouncedSearch.trim(),
        [statusParam]: status,
        ...JSON.parse(extraKey),
        date_from: dateFrom ? `${dateFrom}T00:00:00` : '',
        date_to: dateTo ? `${dateTo}T23:59:59` : '',
        sort_by: sortBy,
        sort_dir: sortDir,
      }),
    [page, debouncedSearch, statusParam, status, extraKey, dateFrom, dateTo, sortBy, sortDir],
  )

  const exportParams = useMemo(() => {
    const { page: _page, page_size: _pageSize, sort_by: _sortBy, sort_dir: _sortDir, ...rest } = listParams
    return rest
  }, [listParams])

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const result = await fetchList(listParams)
      setData(result)
    } catch (error) {
      toast.error(`Could not load ${title.toLowerCase()}`, error.normalizedMessage)
    } finally {
      setLoading(false)
    }
  }, [fetchList, listParams, title, toast])

  useEffect(() => {
    load()
  }, [load])

  const resetFilters = () => {
    setSearch('')
    setStatus('')
    setExtra(Object.fromEntries(extraFilters.map((filter) => [filter.key, ''])))
    setDateFrom('')
    setDateTo('')
    setSortBy(defaultSortBy)
    setSortDir(defaultSortDir)
    setPage(1)
  }

  const handleCreate = async (event) => {
    event.preventDefault()
    setSubmitting(true)
    try {
      await createRecord(form)
      toast.success(`${recordLabel} created`, 'The record is now available for reconciliation.')
      setCreateOpen(false)
      setForm({ ...defaultForm })
      await load()
    } catch (error) {
      toast.error(`Could not create ${recordLabel.toLowerCase()}`, error.normalizedMessage)
    } finally {
      setSubmitting(false)
    }
  }

  const openDetail = async (row) => {
    setSelectedRow(row)
    setDetail({ loading: true })
    setDetailLoading(true)
    try {
      const payload = await fetchDetail(row.id)
      setDetail(payload)
    } catch (error) {
      setDetail({ error: error.normalizedMessage })
    } finally {
      setDetailLoading(false)
    }
  }

  const handleExport = async () => {
    try {
      await downloadRecords(exportParams)
      toast.success('Export ready', `The ${title.toLowerCase()} CSV has been downloaded.`)
    } catch (error) {
      toast.error('Export failed', error.normalizedMessage)
    }
  }

  const hasFilters = Boolean(search || status || dateFrom || dateTo || Object.values(extra).some(Boolean))

  return (
    <div>
      <PageHeader
        eyebrow={eyebrow}
        title={title}
        description={description}
        actions={
          <>
            <Button icon={RefreshCw} onClick={load} loading={loading}>
              Refresh
            </Button>
            <Button icon={Download} onClick={handleExport}>
              Export CSV
            </Button>
            <Button icon={Upload} onClick={() => setImportOpen(true)}>
              Import
            </Button>
            <Button variant="accent" icon={Plus} onClick={() => setCreateOpen(true)}>
              Add {recordLabel.toLowerCase()}
            </Button>
          </>
        }
      />

      <div className="card mb-4 p-4">
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
          <Input
            icon={Search}
            placeholder="Search references…"
            aria-label="Search records"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
          {statusOptions.length > 0 && (
            <Select
              aria-label="Filter by status"
              value={status}
              onChange={(event) => setStatus(event.target.value)}
              options={statusOptions}
              placeholder="All statuses"
            />
          )}
          {extraFilters.map((filter) => (
            <Select
              key={filter.key}
              aria-label={filter.label}
              value={extra[filter.key] || ''}
              onChange={(event) => setExtra((current) => ({ ...current, [filter.key]: event.target.value }))}
              options={filter.options}
              placeholder={`All ${filter.label.toLowerCase()}s`}
            />
          ))}
          <div className="grid grid-cols-2 gap-3">
            <Input
              type="date"
              aria-label="From date"
              value={dateFrom}
              onChange={(event) => setDateFrom(event.target.value)}
            />
            <Input
              type="date"
              aria-label="To date"
              value={dateTo}
              onChange={(event) => setDateTo(event.target.value)}
            />
          </div>
        </div>
        <div className="mt-3 flex items-center justify-between gap-3 border-t border-line pt-3">
          <p className="text-xs text-ink-400">
            {loading ? 'Loading records…' : `${data.total.toLocaleString('en-IN')} matching records`}
          </p>
          {hasFilters && (
            <Button variant="ghost" size="sm" onClick={resetFilters}>
              Clear filters
            </Button>
          )}
        </div>
      </div>

      <div className="card overflow-hidden">
        <DataTable
          columns={columns}
          rows={data.items}
          loading={loading}
          onRowClick={openDetail}
          sortBy={sortBy}
          sortDir={sortDir}
          onSort={(key, dir) => {
            setSortBy(key)
            setSortDir(dir)
          }}
          rowKey={(row) => row.id}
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

      <ImportModal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        title={`Import ${title}`}
        sampleFile={sampleFile}
        importFn={importRecords}
        onImported={load}
      />

      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title={`Add ${recordLabel.toLowerCase()}`}
        description="Create a single record. All amounts are stored with decimal precision."
        size="lg"
        footer={
          <>
            <Button onClick={() => setCreateOpen(false)} disabled={submitting}>
              Cancel
            </Button>
            <Button variant="accent" type="submit" form="resource-create-form" loading={submitting}>
              Create {recordLabel.toLowerCase()}
            </Button>
          </>
        }
      >
        <form id="resource-create-form" onSubmit={handleCreate} className="grid gap-4 sm:grid-cols-2">
          {formFields.map((field) => (
            <div key={field.name} className={field.wide ? 'sm:col-span-2' : ''}>
              {field.type === 'select' ? (
                <Select
                  label={field.label}
                  value={form[field.name] ?? ''}
                  onChange={(event) => setForm((current) => ({ ...current, [field.name]: event.target.value }))}
                  options={field.options || []}
                  required={field.required}
                  hint={field.hint}
                />
              ) : (
                <Input
                  label={field.label}
                  type={field.type || 'text'}
                  step={field.step}
                  min={field.min}
                  max={field.max}
                  placeholder={field.placeholder}
                  hint={field.hint}
                  required={field.required}
                  value={form[field.name] ?? ''}
                  onChange={(event) => setForm((current) => ({ ...current, [field.name]: event.target.value }))}
                />
              )}
            </div>
          ))}
        </form>
      </Modal>

      <Modal
        open={detail !== null}
        onClose={() => setDetail(null)}
        title={`${recordLabel} details`}
        description={selectedRow ? `Reference ${selectedRow.id}` : undefined}
        size="lg"
        footer={
          <>
            <Button
              icon={RefreshCw}
              loading={detailLoading}
              disabled={!selectedRow}
              onClick={() => selectedRow && openDetail(selectedRow)}
            >
              Refresh
            </Button>
            <Button onClick={() => setDetail(null)}>Close</Button>
          </>
        }
      >
        {detail?.loading || detailLoading ? (
          <div className="space-y-3">
            <Skeleton className="h-4 w-1/3" />
            <Skeleton className="h-24 w-full" />
            <Skeleton className="h-4 w-2/3" />
          </div>
        ) : detail?.error ? (
          <div className="rounded-lg bg-danger-bg px-4 py-3 text-sm text-danger-text">{detail.error}</div>
        ) : (
          renderDetail?.(detail)
        )}
      </Modal>
    </div>
  )
}
