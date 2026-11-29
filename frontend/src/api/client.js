import axios from 'axios'

const client = axios.create({
  baseURL: '/api',
  timeout: 60000,
  headers: { Accept: 'application/json' },
})

client.interceptors.request.use((config) => {
  const token = localStorage.getItem('sf_access_token')
  if (token) config.headers.Authorization = `Bearer ${token}`
  return config
})

client.interceptors.response.use(
  (response) => response,
  (error) => {
    const status = error?.response?.status
    if (status === 401 && !window.location.pathname.startsWith('/login')) {
      localStorage.removeItem('sf_access_token')
      window.location.assign('/login')
    }
    const detail = error?.response?.data?.detail || error?.message || 'Something went wrong. Please try again.'
    error.normalizedMessage = Array.isArray(detail) ? detail.map((item) => item.msg || item).join(', ') : detail
    return Promise.reject(error)
  },
)

export function setAuthToken(token) {
  if (token) localStorage.setItem('sf_access_token', token)
  else localStorage.removeItem('sf_access_token')
}

export function getAuthToken() {
  return localStorage.getItem('sf_access_token')
}

export async function downloadFile(url, params = {}, fallbackName = 'download') {
  const response = await client.get(url, { params, responseType: 'blob' })
  const disposition = response.headers?.['content-disposition'] || ''
  const match = disposition.match(/filename="?([^";]+)"?/i)
  const filename = match ? match[1] : fallbackName
  const objectUrl = URL.createObjectURL(new Blob([response.data]))
  const link = document.createElement('a')
  link.href = objectUrl
  link.download = filename
  document.body.appendChild(link)
  link.click()
  link.remove()
  URL.revokeObjectURL(objectUrl)
}

export default client
