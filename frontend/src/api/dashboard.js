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
