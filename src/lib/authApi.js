// Thin client for the /api server (see server/). Every call is same-origin; the session lives in an
// HttpOnly cookie, so nothing secret is ever visible to this code. `fetchImpl` is injectable for tests.

export class ApiError extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}

const KEEPALIVE_MAX_BYTES = 60_000 // browsers cap keepalive request bodies at 64 KiB

export function createApi(fetchImpl = (...a) => globalThis.fetch(...a)) {
  async function request(path, { method = 'GET', body, keepalive = false } = {}) {
    const json = body === undefined ? undefined : JSON.stringify(body)
    const res = await fetchImpl(`/api${path}`, {
      method,
      credentials: 'same-origin',
      headers: json === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: json,
      keepalive: keepalive && json !== undefined && json.length < KEEPALIVE_MAX_BYTES,
    })
    // Without the server (dev, the static e2e preview) the SPA fallback answers with index.html: not JSON -> not ours.
    const isJson = /application\/json/i.test(res.headers?.get?.('content-type') ?? '')
    const data = isJson ? await res.json().catch(() => null) : null
    if (!res.ok || !isJson) throw new ApiError(res.status, data?.error ?? `HTTP ${res.status}`)
    return data
  }

  return {
    /** The Google client id, or null when login is not available (server down, no id configured, no server at all). */
    async getClientId() {
      try {
        const cfg = await request('/config')
        return typeof cfg?.googleClientId === 'string' && cfg.googleClientId ? cfg.googleClientId : null
      } catch {
        return null
      }
    },
    /** The signed-in user, or null when there is no (valid) session. Throws on network/server errors. */
    async getMe() {
      try {
        return (await request('/me')).user
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) return null
        throw err
      }
    },
    async login(credential) {
      return (await request('/auth/google', { method: 'POST', body: { credential } })).user
    },
    logout: () => request('/auth/logout', { method: 'POST', body: {} }),
    getProgress: () => request('/progress'),
    putProgress: (doc, { keepalive = false } = {}) => request('/progress', { method: 'PUT', body: doc, keepalive }),
    getPlaylist: () => request('/playlist'),
    putPlaylist: (doc, { keepalive = false } = {}) => request('/playlist', { method: 'PUT', body: doc, keepalive }),
  }
}

export const api = createApi()
