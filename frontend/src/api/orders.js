import client, { downloadFile } from './client'

export async function fetchOrders(params) {
  const { data } = await client.get('/orders', { params })
  return data
}

export async function fetchOrder(id) {
  const { data } = await client.get(`/orders/${id}`)
  return data
}

export async function createOrder(payload) {
  const { data } = await client.post('/orders', payload)
  return data
}

export async function importOrders(file) {
  const form = new FormData()
  form.append('file', file)
  const { data } = await client.post('/orders/import', form, { headers: { 'Content-Type': 'multipart/form-data' } })
  return data
}

export function exportOrdersUrl(params) {
  const search = new URLSearchParams(params || {}).toString()
  return `/api/orders/export${search ? `?${search}` : ''}`
}

export async function downloadOrders(params = {}) {
  await downloadFile('/orders/export', params, 'merchant_orders_export.csv')
}
