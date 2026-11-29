import client from './client'

export async function runReconciliation() {
  const { data } = await client.post('/reconciliation/run')
  return data
}

export async function fetchReconciliationSummary() {
  const { data } = await client.get('/reconciliation/summary')
  return data
}

export async function fetchReconciliationRuns(limit = 20) {
  const { data } = await client.get('/reconciliation/runs', { params: { limit } })
  return data
}

export async function fetchReconciliationResults(params) {
  const { data } = await client.get('/reconciliation/results', { params })
  return data
}

export async function fetchReconciliationResult(id) {
  const { data } = await client.get(`/reconciliation/results/${id}`)
  return data
}

export async function fetchDiscrepancies(params) {
  const { data } = await client.get('/reconciliation/discrepancies', { params })
  return data
}

export async function updateDiscrepancy(id, investigationStatus) {
  const { data } = await client.patch(`/reconciliation/discrepancies/${id}`, {
    investigation_status: investigationStatus,
  })
  return data
}

export async function fetchDiscrepancyAnalytics(params = {}) {
  const { data } = await client.get('/analytics/discrepancies', { params })
  return data
}

export async function fetchReconciliationTrend(params = {}) {
  const { data } = await client.get('/analytics/reconciliation-trend', { params })
  return data
}
