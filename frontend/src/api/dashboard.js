import client from './client'

export async function fetchDashboardSummary(params = {}) {
  const { data } = await client.get('/dashboard/summary', { params })
  return data
}

export async function fetchDashboardCharts(params = {}) {
  const { data } = await client.get('/dashboard/charts', { params })
  return data
}

export async function fetchDashboardActivity(params = {}) {
  const { data } = await client.get('/dashboard/recent-activity', { params })
  return data
}

export async function fetchSettlementAnalytics(params = {}) {
  const { data } = await client.get('/analytics/settlement', { params })
  return data
}

export async function fetchGatewayPerformance(params = {}) {
  const { data } = await client.get('/analytics/gateways', { params })
  return data
}

export async function fetchAnalyticalDataModel() {
  const { data } = await client.get('/analytics/data-model')
  return data
}
