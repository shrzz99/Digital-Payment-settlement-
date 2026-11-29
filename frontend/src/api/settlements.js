import client, { downloadFile } from './client'

export async function fetchSettlements(params) {
  const { data } = await client.get('/settlements', { params })
  return data
}

export async function fetchSettlement(id) {
  const { data } = await client.get(`/settlements/${id}`)
  return data
}

export async function fetchSettlementGroup(id) {
  const { data } = await client.get(`/settlements/${id}/group`)
  return data
}

export async function createSettlement(payload) {
  const { data } = await client.post('/settlements', payload)
  return data
}

export async function importSettlements(file) {
  const form = new FormData()
  form.append('file', file)
  const { data } = await client.post('/settlements/import', form, { headers: { 'Content-Type': 'multipart/form-data' } })
  return data
}

export function exportSettlementsUrl(params) {
  const search = new URLSearchParams(params || {}).toString()
  return `/api/settlements/export${search ? `?${search}` : ''}`
}

export async function downloadSettlements(params = {}) {
  await downloadFile('/settlements/export', params, 'bank_settlements_export.csv')
}
