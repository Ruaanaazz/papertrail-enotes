let token

export function resetToken() {
  token = undefined
}

export async function api(path, method = 'GET', body) {
  const changes = method !== 'GET'
  if (changes && !token) {
    const response = await fetch('/api/account/csrf', { cache: 'no-store' })
    if (!response.ok) throw new Error('Could not connect. Please try again.')
    token = (await response.json()).token
  }
  const payload = body instanceof FormData ? body : body === undefined ? undefined : JSON.stringify(body)
  const headers = {}
  if (changes) headers['X-CSRF-TOKEN'] = token
  if (typeof payload === 'string') headers['Content-Type'] = 'application/json'
  const response = await fetch('/api' + path, { method, headers, body: payload, cache: 'no-store' })
  const text = await response.text()
  let data
  try { data = text ? JSON.parse(text) : undefined } catch { data = undefined }
  if (!response.ok) {
    if (response.status === 403 || response.status === 401) resetToken()
    if (response.status === 401 && !path.startsWith('/account/')) {
      window.dispatchEvent(new Event('papertrail:session-ended'))
    }
    const error = new Error(data?.message || 'That action could not be completed.')
    error.status = response.status
    throw error
  }
  return data
}
