import client, { setAuthToken } from './client'

export async function login(email, password) {
  const { data } = await client.post('/auth/login', { email, password })
  setAuthToken(data.access_token)
  return data
}

export async function register(payload) {
  const { data } = await client.post('/auth/register', payload)
  setAuthToken(data.access_token)
  return data
}

export async function fetchMe() {
  const { data } = await client.get('/auth/me')
  return data
}

export function logout() {
  setAuthToken(null)
}
