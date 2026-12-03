import { createServer } from 'node:http'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { markAyahs, emptyProgress, setBookmark, setMemorised } from '../src/progress.js'
import { MAX_PLAYLIST_ITEMS, addItems, clearItems, emptyPlaylist, moveItem, setRepeat } from '../src/playlist.js'
import { rangeItem, surahItem } from '../src/lib/playlistItems.js'
import { COOKIE_NAME, MAX_BODY_BYTES, MAX_SESSIONS_PER_USER, PLAYLIST_PUT_LIMIT_PER_MIN, PROGRESS_PUT_LIMIT_PER_MIN, SESSION_MS, createApp } from './app.js'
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
    expect(await res.json()).toEqual({ user: { sub: 'sub-1', name: 'Aisyah Test', picture: 'https://lh3.googleusercontent.com/a/x', email: 'aisyah@example.com' } })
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
    for (const [method, path] of [['POST', '/api/auth/logout'], ['PUT', '/api/progress'], ['PUT', '/api/playlist'], ['POST', '/api/auth/google'], ['DELETE', '/api/progress'], ['DELETE', '/api/playlist']]) {
      expect((await s.call(path, { method, cookie, origin: 'https://evil.example', body: {} })).status, `${method} ${path} foreign`).toBe(403)
      expect((await s.call(path, { method, cookie, origin: null, body: {} })).status, `${method} ${path} none`).toBe(403)
    }
    expect((await s.call('/api/me', { cookie })).status).toBe(200) // the evil logout did not run
  })
  it('allows every configured origin, and GETs need no Origin', async () => {
    expect((await s.call('/api/progress', { method: 'PUT', cookie, origin: 'https://www.hifz.my', body: emptyProgress() })).status).toBe(200)
    expect((await s.call('/api/progress', { cookie, origin: null })).status).toBe(200)
    expect((await s.call('/api/playlist', { method: 'PUT', cookie, origin: 'https://www.hifz.my', body: emptyPlaylist() })).status).toBe(200)
    expect((await s.call('/api/playlist', { cookie, origin: null })).status).toBe(200)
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
  it('applies to PUT /api/playlist too', async () => {
    const big = JSON.stringify({ v: 2, pad: 'x'.repeat(MAX_BODY_BYTES) })
    expect((await s.call('/api/playlist', { method: 'PUT', cookie, body: big })).status).toBe(413)
    expect((await s.call('/api/playlist', { method: 'PUT', cookie, body: JSON.stringify({ pad: 'x'.repeat(MAX_BODY_BYTES - 100) }) })).status).toBe(200)
    expect((await s.call('/api/playlist', { method: 'PUT', cookie, body: '{not json' })).status).toBe(400)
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
  it('keeps the stored document bounded: out-of-range entries are dropped and bookmarks are capped at 2000', async () => {
    const cookie = await s.login('sub-big')
    for (let i = 0; i < 3; i++) {
      const bookmarks = {}
      for (let n = 1; n <= 286; n++) for (let k = 0; k < 9; k++) bookmarks[`2:${n}${k ? '-' + (n + k) : ''}`] = { t: i * 100000 + n * 10 + k }
      bookmarks['999:1'] = { t: 5 } // out of range
      const merged = await put(cookie, { bookmarks, surahs: { 115: { read: [[1, 2]] }, 1: { read: [[1, 999]] } } })
      expect(Object.keys(merged.bookmarks).length).toBeLessThanOrEqual(2000)
      expect(merged.bookmarks).not.toHaveProperty('999:1')
      expect(Object.keys(merged.surahs)).toEqual(['1'])
      expect(merged.surahs['1'].read).toEqual([[1, 7]])
    }
    expect(Buffer.byteLength(s.db.getProgressJson('sub-big'))).toBeLessThan(200 * 1024)
  })
})

describe('playlist sync', () => {
  let s
  beforeAll(async () => { s = await boot() })
  afterAll(() => s.close())
  const put = async (cookie, doc) => (await s.call('/api/playlist', { method: 'PUT', cookie, body: doc })).json()
  const get = async (cookie) => (await s.call('/api/playlist', { cookie })).json()
  const ids = (p) => p.items.map((i) => i.id)
  const T = 1_799_999_000_000 // a bit before the test clock (1_800_000_000_000)

  it('requires a session (GET and PUT)', async () => {
    expect((await s.call('/api/playlist')).status).toBe(401)
    expect((await s.call('/api/playlist', { method: 'PUT', body: emptyPlaylist() })).status).toBe(401)
  })
  it('GET returns the empty playlist before anything is stored; unsupported methods are 405', async () => {
    const cookie = await s.login('pl-empty')
    expect(await get(cookie)).toEqual(emptyPlaylist())
    expect((await s.call('/api/playlist', { method: 'PATCH', cookie, body: {} })).status).toBe(405)
  })
  it('PUT stores and returns the playlist; another device (session) of the same user reads it back', async () => {
    const phone = await s.login('pl-two')
    const laptop = await s.login('pl-two')
    const doc = addItems(emptyPlaylist(), [surahItem(18), rangeItem(2, 285, 286)], T)
    const res = await s.call('/api/playlist', { method: 'PUT', cookie: phone, body: doc })
    expect(res.status).toBe(200)
    expect(res.headers.get('cache-control')).toBe('no-store')
    expect(await res.json()).toEqual(doc)
    expect(await get(laptop)).toEqual(doc)
  })
  it('newest updatedAt wins for the whole document: a stale device cannot overwrite a newer playlist', async () => {
    const phone = await s.login('pl-lww')
    const laptop = await s.login('pl-lww')
    const old = addItems(emptyPlaylist(), [surahItem(1), surahItem(2)], T)
    const newer = moveItem(old, 0, 1, T + 100) // reordered on the phone
    await put(phone, newer)
    const answer = await put(laptop, old) // laptop still has the old order and pushes it
    expect(ids(answer)).toEqual(['s2', 's1']) // the server's newer version comes back so the laptop can adopt it
    expect(ids(await get(phone))).toEqual(['s2', 's1'])
    const cleared = await put(laptop, clearItems(newer, T + 200)) // a later deliberate clear does win
    expect(cleared.items).toEqual([])
    expect((await get(phone)).items).toEqual([])
  })
  it('a fresh guest document (updatedAt 0) never wipes the account playlist', async () => {
    const cookie = await s.login('pl-fresh')
    await put(cookie, addItems(emptyPlaylist(), [surahItem(36)], T))
    expect(ids(await put(cookie, emptyPlaylist()))).toEqual(['s36'])
  })
  it('an empty-but-newer playlist (fresh device, a flag toggled) never wipes the account list; its flags still apply', async () => {
    const cookie = await s.login('pl-nowipe')
    await put(cookie, addItems(emptyPlaylist(), [surahItem(18), surahItem(36)], T))
    const merged = await put(cookie, setRepeat(emptyPlaylist(), true, T + 500))
    expect(ids(merged)).toEqual(['s18', 's36'])
    expect(merged.repeat).toBe(true)
    expect(ids(await get(cookie))).toEqual(['s18', 's36'])
  })
  it('a deliberate clear (newer, marked with clearedAt) does empty the stored list', async () => {
    const cookie = await s.login('pl-clear')
    const list = addItems(emptyPlaylist(), [surahItem(1), surahItem(2)], T)
    await put(cookie, list)
    expect((await put(cookie, clearItems(list, T + 100))).items).toEqual([])
    expect((await get(cookie)).items).toEqual([])
  })
  it('sanitises untrusted input: junk items dropped, v1 numbers migrated, duplicates removed, flags coerced, extras stripped', async () => {
    const cookie = await s.login('pl-san')
    const merged = await put(cookie, {
      updatedAt: T, items: [18, 18, 999, 'x', null, { kind: 'range', surah: 2, from: 9, to: 3 }, { kind: 'range', surah: 2, from: 285, to: 286, evil: 1 }, { kind: 'surah', surah: 36, __proto__: { evil: 1 } }],
      repeat: 'yes', shuffle: 0, junk: 1,
    })
    expect(merged).toEqual({ v: 2, updatedAt: T, items: [surahItem(18), rangeItem(2, 285, 286), surahItem(36)], repeat: true, shuffle: false, starterDismissed: false, clearedAt: 0 })
    expect((await s.call('/api/playlist', { method: 'PUT', cookie, body: '"just a string"' })).status).toBe(200)
    expect((await s.call('/api/playlist', { method: 'PUT', cookie, body: 'null' })).status).toBe(200)
    expect((await s.call('/api/playlist', { method: 'PUT', cookie, body: '[1,2]' })).status).toBe(200)
    expect(await get(cookie)).toEqual(merged) // junk bodies are merged as an empty (oldest) playlist, not as a wipe
  })
  it("one user's playlist is invisible to another, and independent of their progress", async () => {
    const alice = await s.login('pl-alice')
    const bob = await s.login('pl-bob')
    await put(alice, addItems(emptyPlaylist(), [surahItem(67)], T))
    await s.call('/api/progress', { method: 'PUT', cookie: alice, body: markAyahs(emptyProgress(), 'read', 18, 1, 5, 50) })
    expect(await get(bob)).toEqual(emptyPlaylist())
    expect((await (await s.call('/api/progress', { cookie: alice })).json()).surahs['18'].read).toEqual([[1, 5]])
    expect(ids(await get(alice))).toEqual(['s67'])
  })
  it(`caps the stored list at ${MAX_PLAYLIST_ITEMS} items`, async () => {
    const cookie = await s.login('pl-big')
    const items = []
    for (let n = 1; n <= 114; n++) for (let from = 1; from <= 6; from++) items.push(rangeItem(n, from, from + 1)) // 684 unique excerpts
    const merged = await put(cookie, { v: 2, updatedAt: T, items, repeat: false, shuffle: false, starterDismissed: false })
    expect(merged.items).toHaveLength(MAX_PLAYLIST_ITEMS)
    expect(merged.items[0].id).toBe('r1:1-2')
    expect(JSON.parse(s.db.getPlaylistJson('pl-big')).items).toHaveLength(MAX_PLAYLIST_ITEMS)
    expect(Buffer.byteLength(s.db.getPlaylistJson('pl-big'))).toBeLessThan(100 * 1024)
  })
  it('a client clock far in the future cannot pin the playlist: updatedAt is clamped to the server clock (+1 day)', async () => {
    const cookie = await s.login('pl-future')
    const evil = addItems(emptyPlaylist(), [surahItem(1)], 9_999_999_999_999)
    const stored = await put(cookie, evil)
    expect(stored.updatedAt).toBeLessThanOrEqual(s.clock.t + 24 * 60 * 60 * 1000)
    const real = addItems(emptyPlaylist(), [surahItem(2)], s.clock.t + 2 * 24 * 60 * 60 * 1000) // two days ahead: also clamped, and later wins/ties deterministically
    expect(await put(cookie, real)).toHaveProperty('updatedAt')
    s.clock.t += 3 * 24 * 60 * 60 * 1000 // time passes; a genuine edit now is newer than the clamped one
    const fresh = addItems(emptyPlaylist(), [surahItem(3)], s.clock.t)
    expect(ids(await put(cookie, fresh))).toEqual(['s3'])
    s.clock.t -= 3 * 24 * 60 * 60 * 1000
  })
  it('rate-limits PUT /api/playlist per session (60/min -> 429), independently of progress', async () => {
    const a = await s.login('pl-rate')
    const b = await s.login('pl-rate')
    const p = (cookie) => s.call('/api/playlist', { method: 'PUT', cookie, body: emptyPlaylist() })
    for (let i = 0; i < PLAYLIST_PUT_LIMIT_PER_MIN; i++) expect((await p(a)).status).toBe(200)
    expect((await p(a)).status).toBe(429)
    expect((await p(b)).status).toBe(200) // another session is unaffected
    expect((await s.call('/api/progress', { method: 'PUT', cookie: a, body: emptyProgress() })).status).toBe(200) // progress has its own budget
    expect((await s.call('/api/playlist', { cookie: a })).status).toBe(200) // reads are not limited
    s.clock.t += 61_000
    expect((await p(a)).status).toBe(200)
  })
})

describe('abuse limits', () => {
  it('ignores a malformed CF-Connecting-IP (falls back to the socket address) but honours a valid one', async () => {
    const s = await boot()
    try {
      const attempt = (ip) => s.call('/api/auth/google', { method: 'POST', body: { credential: 'x'.repeat(50) }, headers: { 'CF-Connecting-IP': ip } })
      for (let i = 0; i < 20; i++) expect((await attempt(`garbage-${i}`)).status).toBe(401) // all share the socket address
      expect((await attempt('garbage-21')).status).toBe(429) // rotating junk values does not dodge the limit
      expect((await attempt('2001:db8::1')).status).toBe(401) // a real (IPv6) address gets its own bucket
    } finally { await s.close() }
  })

  it('caps active sessions at 10 per user (oldest deleted), leaving other users alone', async () => {
    const s = await boot()
    try {
      const other = await s.login('sub-other')
      const cookies = []
      for (let i = 0; i < MAX_SESSIONS_PER_USER + 2; i++) cookies.push(await s.login('sub-many'))
      expect(s.db.countSessions('sub-many')).toBe(MAX_SESSIONS_PER_USER)
      expect((await s.call('/api/me', { cookie: cookies[0] })).status).toBe(401)
      expect((await s.call('/api/me', { cookie: cookies[1] })).status).toBe(401)
      expect((await s.call('/api/me', { cookie: cookies[2] })).status).toBe(200)
      expect((await s.call('/api/me', { cookie: cookies.at(-1) })).status).toBe(200)
      expect((await s.call('/api/me', { cookie: other })).status).toBe(200)
    } finally { await s.close() }
  })

  it('purges expired sessions of everyone on login', async () => {
    const s = await boot()
    try {
      await s.login('sub-old')
      expect(s.db.countSessions('sub-old')).toBe(1)
      s.clock.t += SESSION_MS + 1000
      await s.login('sub-new')
      expect(s.db.countSessions('sub-old')).toBe(0)
      expect(s.db.countSessions('sub-new')).toBe(1)
    } finally { await s.close() }
  })

  it('rate-limits PUT /api/progress per session (60/min -> 429), not per user or IP', async () => {
    const s = await boot()
    try {
      const a = await s.login('sub-put')
      const b = await s.login('sub-put')
      const put = (cookie) => s.call('/api/progress', { method: 'PUT', cookie, body: emptyProgress() })
      for (let i = 0; i < PROGRESS_PUT_LIMIT_PER_MIN; i++) expect((await put(a)).status).toBe(200)
      expect((await put(a)).status).toBe(429)
      expect((await put(b)).status).toBe(200) // another session is unaffected
      expect((await s.call('/api/progress', { cookie: a })).status).toBe(200) // reads are not limited
      s.clock.t += 61_000
      expect((await put(a)).status).toBe(200)
    } finally { await s.close() }
  })

  it('only keeps Google profile pictures in the session user', async () => {
    const s = await boot()
    try {
      const login = async (picture) => (await (await s.call('/api/auth/google', { method: 'POST', body: { credential: await signToken(keys, { sub: 'sub-pic', picture }) } })).json()).user.picture
      expect(await login('https://lh3.googleusercontent.com/a/abc=s96-c')).toBe('https://lh3.googleusercontent.com/a/abc=s96-c')
      expect(await login('https://evil.example/x.png')).toBe('')
    } finally { await s.close() }
  })
})
