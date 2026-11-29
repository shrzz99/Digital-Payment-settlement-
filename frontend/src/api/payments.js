import client, { downloadFile } from './client'

export async function fetchPayments(params) {
  const { data } = await client.get('/payments', { params })
  return data
}

export async function fetchPayment(id) {
  const { data } = await client.get(`/payments/${id}`)
  return data
}

export async function fetchPaymentReconciliation(id) {
  const { data } = await client.get(`/payments/${id}/reconciliation`)
  return data
}

export async function createPayment(payload) {
  const { data } = await client.post('/payments', payload)
  return data
}

export async function importPayments(file) {
  const form = new FormData()
  form.append('file', file)
  const { data } = await client.post('/payments/import', form, { headers: { 'Content-Type': 'multipart/form-data' } })
  return data
}

export function exportPaymentsUrl(params) {
  const search = new URLSearchParams(params || {}).toString()
  return `/api/payments/export${search ? `?${search}` : ''}`
}

export async function downloadPayments(params = {}) {
  await downloadFile('/payments/export', params, 'payment_transactions_export.csv')
}
