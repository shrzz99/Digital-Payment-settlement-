import client, { downloadFile } from './client'

export async function fetchReportSummary(params) {
  const { data } = await client.get('/reports/summary', { params })
  return data
}

export async function fetchReportRows(params) {
  const { data } = await client.get('/reports/rows', { params })
  return data
}

export function reportExportUrl(kind, format, params = {}) {
  const search = new URLSearchParams({ kind, ...params }).toString()
  return `/api/reports/export/${format}?${search}`
}

export async function downloadReport(kind, format, params = {}) {
  await downloadFile(`/reports/export/${format}`, { kind, ...params }, `reconciliation_${kind}_report.${format}`)
}
