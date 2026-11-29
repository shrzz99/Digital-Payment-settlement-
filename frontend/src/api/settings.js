import client from './client'

export async function fetchReconciliationSettings() {
  const { data } = await client.get('/settings/reconciliation')
  return data
}

export async function saveReconciliationSettings(payload) {
  const { data } = await client.put('/settings/reconciliation', payload)
  return data
}
