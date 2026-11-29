import client from './client'

export async function globalSearch(query) {
  const { data } = await client.get('/search', { params: { q: query } })
  return data
}
