// The HTTP API (framework-free). `createApp` returns a node:http request listener; every dependency
// (db, Google verifier, clock) is injected so tests can drive it without the network.
import { createHash, randomBytes } from 'node:crypto'
import { isIP } from 'node:net'
import { emptyProgress, mergeProgress, sanitizeProgress } from '../src/progress.js'
import { emptyPlaylist, mergePlaylists, sanitizePlaylist } from '../src/playlist.js'
import { createRateLimiter } from './ratelimit.js'

export const COOKIE_NAME = 'hifz_sid'
export const SESSION_MS = 30 * 24 * 60 * 60 * 1000
export const MAX_BODY_BYTES = 256 * 1024
export const MAX_SESSIONS_PER_USER = 10
export const PROGRESS_PUT_LIMIT_PER_MIN = 60
export const PLAYLIST_PUT_LIMIT_PER_MIN = 60
export const LOGIN_LIMIT_PER_MIN = 20
export const PLAYLIST_MAX_CLOCK_SKEW_MS = 24 * 60 * 60 * 1000 // a client clock further ahead than this is clamped (last-writer-wins must not be pinnable)

const STATE_CHANGING = new Set(['POST', 'PUT', 'DELETE', 'PATCH'])
const sha256 = (s) => createHash('sha256').update(s).digest('hex')
const TOKEN_RE = /^[A-Za-z0-9_-]{43}$/

class HttpError extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}

const sessionCookie = (value, maxAgeS) => `${COOKIE_NAME}=${value}; HttpOnly; Secure; SameSite=Lax; Path=/api; Max-Age=${maxAgeS}`

function readCookie(header, name) {
  for (const part of String(header ?? '').split(';')) {
    const i = part.indexOf('=')
    if (i > 0 && part.slice(0, i).trim() === name) return part.slice(i + 1).trim()
  }
  return null
}

function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    const declared = Number(req.headers['content-length'])
    if (declared > limit) return reject(new HttpError(413, 'body too large'))
    const chunks = []
    let size = 0
    req.on('data', (c) => {
      size += c.length
      if (size > limit) {
        chunks.length = 0
        reject(new HttpError(413, 'body too large'))
        req.removeAllListeners('data')
        req.resume()
      } else chunks.push(c)
    })
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')))
    req.on('error', reject)
  })
}

async function readJson(req) {
  const text = await readBody(req, MAX_BODY_BYTES)
  try {
    return JSON.parse(text)
  } catch {
    throw new HttpError(400, 'invalid JSON')
  }
}

export function createApp({ config, db, verifyGoogle = null, now = Date.now }) {
  const loginAllowed = createRateLimiter({ limit: LOGIN_LIMIT_PER_MIN, windowMs: 60_000, now })
  const putAllowed = createRateLimiter({ limit: PROGRESS_PUT_LIMIT_PER_MIN, windowMs: 60_000, now }) // keyed by session
  const playlistPutAllowed = createRateLimiter({ limit: PLAYLIST_PUT_LIMIT_PER_MIN, windowMs: 60_000, now }) // own budget, also keyed by session

  const send = (res, status, body, headers = {}) => {
    const json = JSON.stringify(body)
    res.writeHead(status, {
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Length': Buffer.byteLength(json),
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      ...headers,
    })
    res.end(json)
  }

  // `sub` is the account's own Google id: the client tags its local data with it to tell whose data it holds (never with the email).
  const publicUser = (u) => ({ sub: u.sub, name: u.name, picture: u.picture, email: u.email })

  /** The signed-in user for this request, or null. */
  function currentSession(req) {
    const token = readCookie(req.headers.cookie, COOKIE_NAME)
    if (!token || !TOKEN_RE.test(token)) return null
    const tokenHash = sha256(token)
    const sub = db.sessionSub(tokenHash, now())
    const user = sub ? db.getUser(sub) : null
    return user ? { user, tokenHash } : null
  }

  const requireSession = (req) => {
    const s = currentSession(req)
    if (!s) throw new HttpError(401, 'not signed in')
    return s
  }

  /** Cloudflare's header when it is a well-formed IP, otherwise the socket address (never an arbitrary string as a map key). */
  function clientIp(req) {
    const cf = String(req.headers['cf-connecting-ip'] ?? '').trim()
    return isIP(cf) ? cf : req.socket.remoteAddress || 'unknown'
  }

  const routes = {
    'GET /api/health': (req, res) => send(res, 200, { ok: true }),

    'GET /api/config': (req, res) => send(res, 200, { googleClientId: config.googleClientId || null }),

    'POST /api/auth/google': async (req, res) => {
      if (!verifyGoogle) throw new HttpError(503, 'login is not configured')
      if (!loginAllowed(clientIp(req))) throw new HttpError(429, 'too many attempts')
      const body = await readJson(req)
      const credential = body?.credential
      if (typeof credential !== 'string' || credential.length < 20 || credential.length > 8192) throw new HttpError(400, 'credential required')
      let profile
      try {
        profile = await verifyGoogle(credential)
      } catch (err) {
        // Log the verifier's error code only: never the credential, never the claims.
        console.warn(`[auth] rejected credential (${err?.code ?? err?.name ?? 'error'})`)
        throw new HttpError(401, 'invalid credential')
      }
      const t = now()
      db.upsertUser(profile, t)
      db.purgeSessions(t)
      const previous = currentSession(req)
      if (previous) db.deleteSession(previous.tokenHash)
      const token = randomBytes(32).toString('base64url')
      db.addSession(sha256(token), profile.sub, t, t + SESSION_MS)
      db.trimSessions(profile.sub, MAX_SESSIONS_PER_USER)
      send(res, 200, { user: publicUser(profile) }, { 'Set-Cookie': sessionCookie(token, SESSION_MS / 1000) })
    },

    'GET /api/me': (req, res) => send(res, 200, { user: publicUser(requireSession(req).user) }),

    'POST /api/auth/logout': (req, res) => {
      const s = currentSession(req)
      if (s) db.deleteSession(s.tokenHash)
      send(res, 200, { ok: true }, { 'Set-Cookie': sessionCookie('', 0) })
    },

    'GET /api/progress': (req, res) => {
      const { user } = requireSession(req)
      const json = db.getProgressJson(user.sub)
      send(res, 200, json ? sanitizeProgress(JSON.parse(json)) : emptyProgress())
    },

    'PUT /api/progress': async (req, res) => {
      const { user, tokenHash } = requireSession(req)
      if (!putAllowed(tokenHash)) throw new HttpError(429, 'too many updates')
      const incoming = sanitizeProgress(await readJson(req))
      const stored = db.getProgressJson(user.sub)
      const merged = mergeProgress(stored ? JSON.parse(stored) : emptyProgress(), incoming)
      db.putProgressJson(user.sub, JSON.stringify(merged), now()) // bounded by sanitizeProgress (<= 2000 bookmarks, 114 surahs)
      send(res, 200, merged)
    },

    'GET /api/playlist': (req, res) => {
      const { user } = requireSession(req)
      const json = db.getPlaylistJson(user.sub)
      send(res, 200, json ? sanitizePlaylist(JSON.parse(json)) : emptyPlaylist())
    },

    // Last-writer-wins on the whole document (see mergePlaylists); the answer is the winner so the caller can adopt it.
    'PUT /api/playlist': async (req, res) => {
      const { user, tokenHash } = requireSession(req)
      if (!playlistPutAllowed(tokenHash)) throw new HttpError(429, 'too many updates')
      const incoming = sanitizePlaylist(await readJson(req)) // <= MAX_PLAYLIST_ITEMS valid, de-duplicated items
      incoming.updatedAt = Math.min(incoming.updatedAt, now() + PLAYLIST_MAX_CLOCK_SKEW_MS)
      incoming.clearedAt = Math.min(incoming.clearedAt, incoming.updatedAt)
      const stored = db.getPlaylistJson(user.sub)
      const merged = mergePlaylists(stored ? JSON.parse(stored) : emptyPlaylist(), incoming)
      db.putPlaylistJson(user.sub, JSON.stringify(merged), now()) // bounded: MAX_PLAYLIST_ITEMS small items
      send(res, 200, merged)
    },
  }

  const knownPaths = new Set(Object.keys(routes).map((k) => k.split(' ')[1]))

  return async function handler(req, res) {
    try {
      const path = new URL(req.url, 'http://x').pathname
      const method = req.method === 'HEAD' ? 'GET' : req.method
      if (STATE_CHANGING.has(method) && !config.allowedOrigins.includes(req.headers.origin ?? '')) throw new HttpError(403, 'origin not allowed')
      const route = routes[`${method} ${path}`]
      if (!route) throw new HttpError(knownPaths.has(path) ? 405 : 404, knownPaths.has(path) ? 'method not allowed' : 'not found')
      await route(req, res)
    } catch (err) {
      if (res.headersSent) return res.destroy()
      if (err instanceof HttpError) {
        if (err.status === 413) res.on('finish', () => req.socket.destroy()) // do not keep reading an oversized upload
        return send(res, err.status, { error: err.message }, err.status === 413 ? { Connection: 'close' } : {})
      }
      console.error('[api] unhandled', err?.name, err?.message)
      send(res, 500, { error: 'internal error' })
    }
  }
}
