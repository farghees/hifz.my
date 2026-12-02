import { createServer } from 'node:http'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { markAyahs, emptyProgress, setBookmark, setMemorised } from '../src/progress.js'
import { COOKIE_NAME, MAX_BODY_BYTES, SESSION_MS, createApp } from './app.js'
import { openDb } from './db.js'
import { createGoogleVerifier } from './google.js'
import { CLIENT_ID, makeKeys, signToken } from './test-helpers.js'

const ORIGIN = 'https://hifz.my'
vi.spyOn(console, 'warn').mockImplementation(() => {}) // the server logs a one-line reason for each rejected credential
const keys = await makeKeys()

/** Boot the real handler on an ephemeral loopback port. `clock.t` is the injected "now". */
async function boot({ clientId = CLIENT_ID } = {}) {
  const clock = { t: 1_800_000_000_000 }
  const db = openDb(':memory:')
  const config = { googleClientId: clientId, allowedOrigins: [ORIGIN, 'https://www.hifz.my'] }
  const verifyGoogle = clientId ? createGoogleVerifier({ clientId, jwks: keys.jwks }) : null
  const server = createServer(createApp({ config, db, verifyGoogle, now: () => clock.t }))
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const base = `http://127.0.0.1:${server.address().port}`
  const call = (path, { method = 'GET', body, cookie, origin = ORIGIN, headers = {} } = {}) =>
    fetch(base + path, {
      method,
      headers: {
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...(cookie ? { Cookie: cookie } : {}),
        ...(origin ? { Origin: origin } : {}),
        ...headers,
      },
      body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
    })
  /** Sign in as `sub`; resolves to the cookie header value ("hifz_sid=…"). */
  const login = async (sub = 'sub-a') => {
    const res = await call('/api/auth/google', { method: 'POST', body: { credential: await signToken(keys, { sub }) } })
    expect(res.status).toBe(200)
    return res.headers.getSetCookie()[0].split(';')[0]
  }
  return { base, clock, db, call, login, close: () => new Promise((r) => server.close(() => { db.close(); r() })) }
}

describe('config + health', () => {
  let s
  beforeAll(async () => { s = await boot() })
  afterAll(() => s.close())
  it('GET /api/config returns the client id and is never cached', async () => {
    const res = await s.call('/api/config')
    expect(await res.json()).toEqual({ googleClientId: CLIENT_ID })
    expect(res.headers.get('cache-control')).toBe('no-store')
    expect(res.headers.get('content-type')).toMatch(/application\/json/)
  })
  it('GET /api/health', async () => {
    expect(await (await s.call('/api/health')).json()).toEqual({ ok: true })
  })
  it('unknown path 404, wrong method 405, both JSON', async () => {
    const a = await s.call('/api/nope')
    expect(a.status).toBe(404)
    expect(await a.json()).toHaveProperty('error')
    expect((await s.call('/api/config', { method: 'DELETE' })).status).toBe(405)
  })
})

describe('without a Google client id', () => {
  let s
  beforeAll(async () => { s = await boot({ clientId: '' }) })
  afterAll(() => s.close())
  it('/api/config reports null and login is disabled (503)', async () => {
    expect(await (await s.call('/api/config')).json()).toEqual({ googleClientId: null })
    const res = await s.call('/api/auth/google', { method: 'POST', body: { credential: 'x'.repeat(40) } })
    expect(res.status).toBe(503)
  })
  it('everything else still answers', async () => {
    expect((await s.call('/api/health')).status).toBe(200)
    expect((await s.call('/api/me')).status).toBe(401)
  })
})

describe('login + sessions', () => {
  let s
  beforeAll(async () => { s = await boot() })
  afterAll(() => s.close())

  it('sets a hardened cookie, returns the user, and stores only the token hash', async () => {
    const res = await s.call('/api/auth/google', { method: 'POST', body: { credential: await signToken(keys, { sub: 'sub-1' }) } })
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ user: { name: 'Aisyah Test', picture: 'https://lh3.googleusercontent.com/a/x', email: 'aisyah@example.com' } })
    const cookie = res.headers.getSetCookie()[0]
    expect(cookie).toMatch(new RegExp(`^${COOKIE_NAME}=[A-Za-z0-9_-]{43}; HttpOnly; Secure; SameSite=Lax; Path=/api; Max-Age=2592000$`))
    const token = cookie.split(';')[0].split('=')[1]
    expect(s.db.sessionSub(token, s.clock.t)).toBeNull() // raw token is not what is stored
    expect(s.db.getUser('sub-1')).toMatchObject({ sub: 'sub-1', email: 'aisyah@example.com' })
  })

  it('GET /api/me: 401 anonymous, user with the cookie, 401 for a forged cookie', async () => {
    expect((await s.call('/api/me')).status).toBe(401)
    const cookie = await s.login('sub-me')
    expect(await (await s.call('/api/me', { cookie })).json()).toMatchObject({ user: { name: 'Aisyah Test' } })
    expect((await s.call('/api/me', { cookie: `${COOKIE_NAME}=${'A'.repeat(43)}` })).status).toBe(401)
  })

  it('rejects wrong-audience and garbage credentials with 401/400 and sets no cookie', async () => {
    const bad = await s.call('/api/auth/google', { method: 'POST', body: { credential: await signToken(keys, {}, { aud: 'other' }) } })
    expect(bad.status).toBe(401)
    expect(bad.headers.getSetCookie()).toEqual([])
    expect((await s.call('/api/auth/google', { method: 'POST', body: { credential: 'x'.repeat(50) } })).status).toBe(401)
    expect((await s.call('/api/auth/google', { method: 'POST', body: {} })).status).toBe(400)
    expect((await s.call('/api/auth/google', { method: 'POST', body: '{not json' })).status).toBe(400)
  })

  it('sessions expire after 30 days', async () => {
    const cookie = await s.login('sub-exp')
    s.clock.t += SESSION_MS - 1000
    expect((await s.call('/api/me', { cookie })).status).toBe(200)
    s.clock.t += 2000
    expect((await s.call('/api/me', { cookie })).status).toBe(401)
  })

  it('logout ends the session and clears the cookie', async () => {
    const cookie = await s.login('sub-out')
    const res = await s.call('/api/auth/logout', { method: 'POST', cookie })
    expect(res.status).toBe(200)
    expect(res.headers.getSetCookie()[0]).toMatch(/Max-Age=0/)
    expect((await s.call('/api/me', { cookie })).status).toBe(401)
    expect((await s.call('/api/auth/logout', { method: 'POST' })).status).toBe(200) // idempotent when anonymous
  })

  it('a fresh login replaces the session that came with the request', async () => {
    const first = await s.login('sub-re')
    const res = await s.call('/api/auth/google', { method: 'POST', cookie: first, body: { credential: await signToken(keys, { sub: 'sub-re' }) } })
    expect(res.status).toBe(200)
    expect((await s.call('/api/me', { cookie: first })).status).toBe(401)
  })
})

describe('CSRF: Origin check on state-changing requests', () => {
  let s, cookie
  beforeAll(async () => { s = await boot(); cookie = await s.login('sub-csrf') })
  afterAll(() => s.close())
  it('rejects POST/PUT/DELETE from a foreign or missing Origin (403)', async () => {
    for (const [method, path] of [['POST', '/api/auth/logout'], ['PUT', '/api/progress'], ['POST', '/api/auth/google'], ['DELETE', '/api/progress']]) {
      expect((await s.call(path, { method, cookie, origin: 'https://evil.example', body: {} })).status, `${method} ${path} foreign`).toBe(403)
      expect((await s.call(path, { method, cookie, origin: null, body: {} })).status, `${method} ${path} none`).toBe(403)
    }
    expect((await s.call('/api/me', { cookie })).status).toBe(200) // the evil logout did not run
  })
  it('allows every configured origin, and GETs need no Origin', async () => {
    expect((await s.call('/api/progress', { method: 'PUT', cookie, origin: 'https://www.hifz.my', body: emptyProgress() })).status).toBe(200)
    expect((await s.call('/api/progress', { cookie, origin: null })).status).toBe(200)
  })
})

describe('body cap', () => {
  let s, cookie
  beforeAll(async () => { s = await boot(); cookie = await s.login('sub-cap') })
  afterAll(() => s.close())
  it('413 when the body exceeds 256 KB, and a body just under the cap is parsed', async () => {
    const big = JSON.stringify({ v: 1, pad: 'x'.repeat(MAX_BODY_BYTES) })
    const res = await s.call('/api/progress', { method: 'PUT', cookie, body: big })
    expect(res.status).toBe(413)
    const ok = await s.call('/api/progress', { method: 'PUT', cookie, body: JSON.stringify({ pad: 'x'.repeat(MAX_BODY_BYTES - 100) }) })
    expect(ok.status).toBe(200)
  })
  it('413 also for a chunked body with no Content-Length', async () => {
    const chunk = new TextEncoder().encode('x'.repeat(64 * 1024))
    let sent = 0
    const body = new ReadableStream({ pull(c) { if (sent++ < 6) c.enqueue(chunk); else c.close() } })
    const res = await fetch(s.base + '/api/progress', { method: 'PUT', body, duplex: 'half', headers: { Origin: ORIGIN, Cookie: cookie, 'Content-Type': 'application/json' } })
    expect(res.status).toBe(413)
  })
})

describe('login rate limit', () => {
  it('429 after 20 attempts a minute per client IP (CF-Connecting-IP), other IPs unaffected', async () => {
    const s = await boot()
    try {
      const attempt = (ip) => s.call('/api/auth/google', { method: 'POST', body: { credential: 'x'.repeat(50) }, headers: { 'CF-Connecting-IP': ip } })
      for (let i = 0; i < 20; i++) expect((await attempt('203.0.113.7')).status).toBe(401)
      expect((await attempt('203.0.113.7')).status).toBe(429)
      expect((await attempt('203.0.113.8')).status).toBe(401)
      s.clock.t += 61_000
      expect((await attempt('203.0.113.7')).status).toBe(401)
    } finally { await s.close() }
  })
})

describe('progress sync', () => {
  let s
  beforeAll(async () => { s = await boot() })
  afterAll(() => s.close())
  const put = async (cookie, doc) => (await s.call('/api/progress', { method: 'PUT', cookie, body: doc })).json()

  it('requires a session', async () => {
    expect((await s.call('/api/progress')).status).toBe(401)
    expect((await s.call('/api/progress', { method: 'PUT', body: emptyProgress() })).status).toBe(401)
  })
  it('GET returns the empty document before anything is stored', async () => {
    const cookie = await s.login('sub-empty')
    expect(await (await s.call('/api/progress', { cookie })).json()).toEqual(emptyProgress())
  })
  it('two devices do not clobber each other: the server merges and returns the merged doc', async () => {
    const phone = await s.login('sub-two')
    const laptop = await s.login('sub-two')
    const a = markAyahs(emptyProgress(), 'read', 2, 1, 10, 100)
    const b = setBookmark(markAyahs(emptyProgress(), 'read', 2, 8, 20, 200), 2, 255, 255, true, 200)
    await put(phone, a)
    const merged = await put(laptop, b) // laptop never saw the phone's progress
    expect(merged.surahs['2'].read).toEqual([[1, 20]])
    expect(merged.bookmarks['2:255']).toEqual({ t: 200 })
    expect(await (await s.call('/api/progress', { cookie: phone })).json()).toEqual(merged)
  })
  it('un-marking memorised on a newer device wins over an older stored state', async () => {
    const cookie = await s.login('sub-mem')
    const on = setMemorised(emptyProgress(), 1, 1, 7, true, 10)
    await put(cookie, on)
    const merged = await put(cookie, setMemorised(on, 1, 1, 7, false, 20))
    expect(merged.surahs['1'].memorised).toEqual([])
  })
  it('sanitises untrusted input before storing it', async () => {
    const cookie = await s.login('sub-san')
    const merged = await put(cookie, { surahs: { x: { read: [[1, 2]] }, 5: { read: [[3, 'z']], __proto__: { evil: 1 } } }, bookmarks: { bad: { t: 1 } }, junk: 1 })
    expect(merged.surahs).toEqual({ 5: { read: [], listened: [], memorised: [], memAt: 0 } })
    expect(merged.bookmarks).toEqual({})
    expect(merged).not.toHaveProperty('junk')
    expect((await s.call('/api/progress', { method: 'PUT', cookie, body: '"just a string"' })).status).toBe(200)
  })
  it("one user's progress is invisible to another", async () => {
    const alice = await s.login('sub-alice')
    const bob = await s.login('sub-bob')
    await put(alice, markAyahs(emptyProgress(), 'read', 18, 1, 5, 50))
    expect(await (await s.call('/api/progress', { cookie: bob })).json()).toEqual(emptyProgress())
  })
  it('keeps the stored document bounded (413 once the merged doc passes 512 KB)', { timeout: 60_000 }, async () => {
    const cookie = await s.login('sub-big')
    let status = 200
    for (let i = 0; i < 12 && status === 200; i++) {
      const bookmarks = {}
      for (let n = 1; n <= 8000; n++) bookmarks[`${i + 1}:${n}`] = { t: 1 }
      status = (await s.call('/api/progress', { method: 'PUT', cookie, body: { bookmarks } })).status
    }
    expect(status).toBe(413)
  })
})
