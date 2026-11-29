import { ArrowDown, ArrowUp, ChevronsUpDown } from 'lucide-react'
import EmptyState from './EmptyState'
import { TableSkeleton } from './Skeleton'

export default function DataTable({
  columns = [],
  rows = [],
  loading = false,
  onRowClick,
  rowKey = (row) => row.id,
  emptyTitle = 'No records found',
  emptyDescription = 'Try adjusting your search or filters.',
  emptyAction,
  sortBy,
  sortDir = 'asc',
  onSort,
  compact = false,
  footer,
}) {
  const handleSort = (column) => {
    if (!column.sortable || !onSort) return
    const nextDir = sortBy === column.key && sortDir === 'asc' ? 'desc' : 'asc'
    onSort(column.key, nextDir)
  }

  return (
    <div className="overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full min-w-[720px] border-collapse text-left">
          <thead>
            <tr className="border-b border-line bg-slate-50/70">
              {columns.map((column) => (
                <th
                  key={column.key}
                  scope="col"
                  className={`whitespace-nowrap px-5 ${compact ? 'py-2.5' : 'py-3'} text-[11px] font-semibold uppercase tracking-wide text-ink-600 ${column.align === 'right' ? 'text-right' : column.align === 'center' ? 'text-center' : 'text-left'} ${column.className || ''}`}
                  style={column.width ? { width: column.width } : undefined}
                >
                  {column.sortable && onSort ? (
                    <button
                      type="button"
                      onClick={() => handleSort(column)}
                      className="focus-ring inline-flex items-center gap-1.5 rounded transition hover:text-ink-900"
                    >
                      {column.header}
                      {sortBy === column.key ? (
                        sortDir === 'asc' ? <ArrowUp className="h-3 w-3" /> : <ArrowDown className="h-3 w-3" />
                      ) : (
                        <ChevronsUpDown className="h-3 w-3 text-ink-400" />
                      )}
                    </button>
                  ) : (
                    column.header
                  )}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-line/80">
            {loading ? (
              <tr>
                <td colSpan={columns.length} className="p-0">
                  <TableSkeleton rows={6} cols={columns.length} />
                </td>
              </tr>
            ) : rows.length === 0 ? (
              <tr>
                <td colSpan={columns.length} className="p-0">
                  <EmptyState title={emptyTitle} description={emptyDescription} action={emptyAction} />
                </td>
              </tr>
            ) : (
              rows.map((row) => (
                <tr
                  key={rowKey(row)}
                  onClick={() => onRowClick?.(row)}
                  className={`${onRowClick ? 'cursor-pointer' : ''} table-row-hover`}
                >
                  {columns.map((column) => (
                    <td
                      key={column.key}
                      className={`whitespace-nowrap px-5 ${compact ? 'py-2.5' : 'py-3.5'} text-sm text-ink-700 ${column.align === 'right' ? 'text-right' : column.align === 'center' ? 'text-center' : 'text-left'} ${column.cellClassName || ''}`}
                    >
                      {column.render ? column.render(row) : row[column.key] ?? '—'}
                    </td>
                  ))}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
      {footer}
    </div>
  )
}
