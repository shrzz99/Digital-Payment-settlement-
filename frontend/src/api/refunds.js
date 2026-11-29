import client, { downloadFile } from './client'

export async function fetchRefunds(params) {
  const { data } = await client.get('/refunds', { params })
  return data
}

export async function fetchRefund(id) {
  const { data } = await client.get(`/refunds/${id}`)
  return data
}

export async function createRefund(payload) {
  const { data } = await client.post('/refunds', payload)
  return data
}

export async function importRefunds(file) {
  const form = new FormData()
  form.append('file', file)
  const { data } = await client.post('/refunds/import', form, { headers: { 'Content-Type': 'multipart/form-data' } })
  return data
}

export function exportRefundsUrl(params) {
  const search = new URLSearchParams(params || {}).toString()
  return `/api/refunds/export${search ? `?${search}` : ''}`
}

export async function downloadRefunds(params = {}) {
  await downloadFile('/refunds/export', params, 'refunds_export.csv')
}

export async function fetchRefundAnalytics(params = {}) {
  const { data } = await client.get('/analytics/refunds', { params })
  return data
}
