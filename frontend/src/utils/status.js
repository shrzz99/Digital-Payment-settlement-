const TONES = {
  MATCHED: { label: 'Matched', tone: 'success' },
  SUCCESS: { label: 'Success', tone: 'success' },
  SETTLED: { label: 'Settled', tone: 'success' },
  COMPLETED: { label: 'Completed', tone: 'success' },
  PAID: { label: 'Paid', tone: 'success' },
  RESOLVED: { label: 'Resolved', tone: 'success' },
  CAPTURED: { label: 'Captured', tone: 'success' },

  PARTIALLY_MATCHED: { label: 'Partially matched', tone: 'warning' },
  PARTIAL_SETTLEMENT: { label: 'Partial settlement', tone: 'warning' },
  PENDING: { label: 'Pending', tone: 'warning' },
  IN_REVIEW: { label: 'In review', tone: 'warning' },
  REFUNDED: { label: 'Refunded', tone: 'warning' },
  PROCESSING_FEE_MISMATCH: { label: 'Fee mismatch', tone: 'warning' },
  TAX_MISMATCH: { label: 'Tax mismatch', tone: 'warning' },

  AMOUNT_MISMATCH: { label: 'Amount mismatch', tone: 'danger' },
  UNMATCHED: { label: 'Unmatched', tone: 'danger' },
  MISSING_SETTLEMENT: { label: 'Missing settlement', tone: 'danger' },
  REFUND_MISMATCH: { label: 'Refund mismatch', tone: 'danger' },
  DUPLICATE: { label: 'Duplicate', tone: 'danger' },
  FAILED: { label: 'Failed', tone: 'danger' },
  OVER_SETTLEMENT: { label: 'Over settlement', tone: 'danger' },
  DUPLICATE_CAPTURE: { label: 'Duplicate capture', tone: 'danger' },
  MISSING_GATEWAY_TRANSACTION: { label: 'Missing gateway txn', tone: 'danger' },
  MISSING_SUCCESSFUL_CAPTURE: { label: 'Missing capture', tone: 'danger' },
  REFUND_WITHOUT_TRANSACTION: { label: 'Refund without txn', tone: 'danger' },
  MISSING_REFUND_RECORD: { label: 'Missing refund', tone: 'danger' },
  SETTLEMENT_NET_MISMATCH: { label: 'Net mismatch', tone: 'danger' },
  UNMATCHED_SETTLEMENT: { label: 'Unmatched settlement', tone: 'danger' },
  PENDING_SETTLEMENT: { label: 'Pending settlement', tone: 'warning' },
  UNMATCHED_REFERENCE: { label: 'Reference mismatch', tone: 'warning' },

  OPEN: { label: 'Open', tone: 'info' },
  IGNORED: { label: 'Ignored', tone: 'neutral' },
}

export function statusMeta(status) {
  const key = String(status || '').toUpperCase()
  return TONES[key] || { label: String(status || '—').replaceAll('_', ' '), tone: 'neutral' }
}

export const TONE_CLASSES = {
  success: 'bg-success-bg text-success-text ring-success-text/10',
  warning: 'bg-warning-bg text-warning-text ring-warning-text/10',
  danger: 'bg-danger-bg text-danger-text ring-danger-text/10',
  info: 'bg-info-bg text-info-text ring-info-text/10',
  neutral: 'bg-slate-100 text-ink-500 ring-ink-400/10',
}

export const TONE_DOTS = {
  success: 'bg-success-solid',
  warning: 'bg-warning-solid',
  danger: 'bg-danger-solid',
  info: 'bg-accent-500',
  neutral: 'bg-slate-400',
}
