import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createProgressStore, emptyProgress, markAyahs, mergeProgress, setBookmark, surahStats } from '../progress.js'
import { ApiError, createApi } from './authApi.js'
import { REFRESH_MIN_INTERVAL_MS, createProgressSync, sameDoc } from './syncProgress.js'

const mem = () => {
  const m = new Map()
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k) }
}

/** A fake server holding one progress document and merging PUTs like the real one does. */
function fakeServer(initial = emptyProgress()) {
  const srv = {
    doc: initial,
    online: true,
    status: 0, // set to an HTTP status to make every call fail with it
    puts: [],
    gets: 0,
    keepalives: [],
    api: {
      async getProgress() {
        srv.gets += 1
        srv.check()
        return srv.doc
      },
      async putProgress(doc, { keepalive = false } = {}) {
        srv.check()
        srv.puts.push(doc)
        srv.keepalives.push(keepalive)
        srv.doc = mergeProgress(srv.doc, doc)
        return srv.doc
      },
    },
    check() {
      if (!srv.online) throw new TypeError('network down')
      if (srv.status) throw new ApiError(srv.status, 'nope')
    },
  }
  return srv
}

const setup = (server, opts = {}) => {
  const store = createProgressStore(mem(), { debounceMs: 1 })
  const statuses = []
  const onUnauthorized = vi.fn()
  const sync = createProgressSync({ store, api: server.api, onStatus: (s) => statuses.push(s), onUnauthorized, ...opts })
  return { store, sync, statuses, onUnauthorized }
}

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

describe('sameDoc', () => {
  it('compares structure, not key order', () => {
    expect(sameDoc({ a: 1, b: [1, { c: 2 }] }, { b: [1, { c: 2 }], a: 1 })).toBe(true)
    expect(sameDoc({ a: 1 }, { a: 2 })).toBe(false)
    expect(sameDoc([1], { 0: 1 })).toBe(false)
  })
})

describe('login / app-load sync', () => {
  it('merges local + remote, stores the merge locally and PUTs it', async () => {
    const server = fakeServer(markAyahs(emptyProgress(), 'read', 2, 1, 10, 100))
    const { store, sync, statuses } = setup(server)
    store.update((p) => markAyahs(p, 'read', 2, 8, 20, 200))
    store.update((p) => setBookmark(p, 3, 7, 7, true, 210))
    await sync.start()
    const expected = mergeProgress(markAyahs(emptyProgress(), 'read', 2, 1, 10, 100), store.get())
    expect(surahStats(store.get(), 2).read).toBe(20) // 1..20: guest progress and the other device's, both kept
    expect(store.get().bookmarks['3:7']).toBeTruthy()
    expect(server.puts).toHaveLength(1)
    expect(sameDoc(server.puts[0], expected)).toBe(true)
    expect(sameDoc(server.doc, store.get())).toBe(true)
    expect(statuses.at(-1)).toBe('synced')
    sync.stop()
  })

  it('a guest with nothing yet simply adopts the account progress', async () => {
    const server = fakeServer(markAyahs(emptyProgress(), 'listened', 18, 1, 30, 50))
    const { store, sync } = setup(server)
    await sync.start()
    expect(surahStats(store.get(), 18).listened).toBe(30)
    sync.stop()
  })

  it('does not echo the adopted remote data back as a "new local change"', async () => {
    const server = fakeServer(markAyahs(emptyProgress(), 'read', 1, 1, 7, 10))
    const { store, sync } = setup(server)
    await sync.start()
    await vi.advanceTimersByTimeAsync(20_000)
    expect(server.puts).toHaveLength(1) // only the initial PUT
    expect(sameDoc(store.get(), server.doc)).toBe(true)
    sync.stop()
  })
})

describe('pushing local changes', () => {
  it('sends a change ~3 s after it happens, coalescing several edits into one PUT', async () => {
    const server = fakeServer()
    const { store, sync } = setup(server)
    await sync.start()
    server.puts.length = 0
    store.update((p) => markAyahs(p, 'read', 2, 1, 5, 1000))
    await vi.advanceTimersByTimeAsync(1500)
    store.update((p) => markAyahs(p, 'read', 2, 6, 9, 1001))
    await vi.advanceTimersByTimeAsync(1400)
    expect(server.puts).toHaveLength(0) // < 3 s since the first change
    await vi.advanceTimersByTimeAsync(300)
    expect(server.puts).toHaveLength(1)
    expect(surahStats(server.puts[0], 2).read).toBe(9)
    expect(server.doc.surahs['2'].read).toEqual([[1, 9]])
    sync.stop()
  })

  it('constant activity cannot starve the push (one timer at a time, not a sliding debounce)', async () => {
    const server = fakeServer()
    const { store, sync } = setup(server)
    await sync.start()
    server.puts.length = 0
    for (let n = 1; n <= 10; n++) {
      store.update((p) => markAyahs(p, 'listened', 5, n, n, 2000 + n))
      await vi.advanceTimersByTimeAsync(1000)
    }
    expect(server.puts.length).toBeGreaterThanOrEqual(3)
    sync.stop()
  })

  it('flush() pushes immediately with keepalive (page hidden) and cancels the pending timer', async () => {
    const server = fakeServer()
    const { store, sync } = setup(server)
    await sync.start()
    server.puts.length = 0
    server.keepalives.length = 0
    store.update((p) => markAyahs(p, 'read', 9, 1, 3, 3000))
    await sync.flush({ keepalive: true })
    expect(server.puts).toHaveLength(1)
    expect(server.keepalives).toEqual([true])
    await vi.advanceTimersByTimeAsync(10_000)
    expect(server.puts).toHaveLength(1) // the 3 s timer was cancelled
    await sync.flush({ keepalive: true }) // nothing pending -> no request
    expect(server.puts).toHaveLength(1)
    sync.stop()
  })

  it('pulls in what another device pushed meanwhile, without losing the local change', async () => {
    const server = fakeServer()
    const { store, sync } = setup(server)
    await sync.start()
    server.doc = mergeProgress(server.doc, markAyahs(emptyProgress(), 'read', 4, 1, 50, 7000)) // other device
    store.update((p) => markAyahs(p, 'read', 4, 40, 60, 7100))
    await vi.advanceTimersByTimeAsync(3100)
    expect(store.get().surahs['4'].read).toEqual([[1, 60]])
    expect(server.doc.surahs['4'].read).toEqual([[1, 60]])
    sync.stop()
  })

  it('a change made while a PUT is in flight is sent afterwards, not marked as synced', async () => {
    const server = fakeServer()
    const { store, sync } = setup(server)
    await sync.start()
    const real = server.api.putProgress
    let release
    server.api.putProgress = (doc, o) => new Promise((r) => { release = () => r(real(doc, o)) }) // holds the request open
    store.update((p) => markAyahs(p, 'read', 6, 1, 2, 8000))
    await vi.advanceTimersByTimeAsync(3100) // PUT in flight
    store.update((p) => markAyahs(p, 'read', 6, 3, 4, 8001)) // edited while it is out
    server.api.putProgress = real
    release()
    await sync.flush() // page hidden right after: the in-flight edit must still be pending, then get sent
    expect(server.doc.surahs['6'].read).toEqual([[1, 4]])
    sync.stop()
  })
})

describe('failures never lose local data', () => {
  it('offline: local progress stays, status is "error", retried with back-off, then converges', async () => {
    const server = fakeServer()
    const { store, sync, statuses } = setup(server)
    await sync.start()
    server.online = false
    store.update((p) => markAyahs(p, 'read', 2, 1, 5, 100))
    await vi.advanceTimersByTimeAsync(3100)
    expect(statuses.at(-1)).toBe('error')
    expect(surahStats(store.get(), 2).read).toBe(5)
    await vi.advanceTimersByTimeAsync(60_000)
    expect(surahStats(store.get(), 2).read).toBe(5) // still local
    server.online = true
    await vi.advanceTimersByTimeAsync(70_000)
    expect(statuses.at(-1)).toBe('synced')
    expect(server.doc.surahs['2'].read).toEqual([[1, 5]])
    sync.stop()
  })

  it('initial GET failing keeps local data and still syncs (via PUT) once the server is back', async () => {
    const server = fakeServer(markAyahs(emptyProgress(), 'read', 3, 1, 9, 50))
    server.online = false
    const { store, sync, statuses } = setup(server)
    store.update((p) => markAyahs(p, 'read', 2, 1, 4, 60))
    await sync.start()
    expect(statuses.at(-1)).toBe('error')
    expect(surahStats(store.get(), 2).read).toBe(4)
    server.online = true
    await vi.advanceTimersByTimeAsync(10_000)
    expect(statuses.at(-1)).toBe('synced')
    expect(surahStats(store.get(), 3).read).toBe(9) // the account's progress arrived with the PUT answer
    expect(surahStats(server.doc, 2).read).toBe(4)
    sync.stop()
  })

  it('a 401 stops syncing, tells the app, and leaves local progress alone', async () => {
    const server = fakeServer()
    const { store, sync, onUnauthorized } = setup(server)
    await sync.start()
    server.status = 401
    store.update((p) => markAyahs(p, 'read', 2, 1, 5, 100))
    await vi.advanceTimersByTimeAsync(3100)
    expect(onUnauthorized).toHaveBeenCalledTimes(1)
    const putsBefore = server.puts.length
    store.update((p) => markAyahs(p, 'read', 2, 6, 8, 101))
    await vi.advanceTimersByTimeAsync(20_000)
    expect(server.puts).toHaveLength(putsBefore) // stopped
    expect(surahStats(store.get(), 2).read).toBe(8)
  })

  it('stop() (sign-out) stops pushing; local data stays', async () => {
    const server = fakeServer()
    const { store, sync } = setup(server)
    await sync.start()
    sync.stop()
    server.puts.length = 0
    store.update((p) => markAyahs(p, 'read', 2, 1, 5, 100))
    await vi.advanceTimersByTimeAsync(20_000)
    expect(server.puts).toHaveLength(0)
    expect(surahStats(store.get(), 2).read).toBe(5)
  })
})

describe('refresh() on focus (progress)', () => {
  it('pulls progress another device made meanwhile, without echoing it back, and is throttled to once per 30 s', async () => {
    const server = fakeServer()
    const { store, sync } = setup(server)
    await sync.start()
    server.doc = markAyahs(server.doc, 'read', 4, 1, 50, 7000)
    await sync.refresh()
    expect(server.gets).toBe(1) // throttled: start() just fetched
    expect(surahStats(store.get(), 4).read).toBe(0)
    await vi.advanceTimersByTimeAsync(REFRESH_MIN_INTERVAL_MS + 1)
    await sync.refresh()
    expect(server.gets).toBe(2)
    expect(surahStats(store.get(), 4).read).toBe(50)
    await vi.advanceTimersByTimeAsync(20_000)
    expect(server.puts).toHaveLength(1)
    sync.stop()
  })

  it('keeps unsent local progress when merging in the remote copy', async () => {
    const server = fakeServer()
    const { store, sync } = setup(server)
    await sync.start()
    server.doc = markAyahs(server.doc, 'read', 4, 1, 50, 7000)
    store.update((p) => markAyahs(p, 'read', 4, 40, 60, 7100))
    await vi.advanceTimersByTimeAsync(REFRESH_MIN_INTERVAL_MS + 1) // the 3 s push already ran and merged
    await sync.refresh()
    expect(store.get().surahs['4'].read).toEqual([[1, 60]])
    sync.stop()
  })

  it('does nothing when stopped or not started, and swallows network failures', async () => {
    const server = fakeServer()
    const { store, sync } = setup(server)
    await sync.refresh()
    expect(server.gets).toBe(0)
    await sync.start()
    store.update((p) => markAyahs(p, 'read', 2, 1, 5, 100))
    await vi.advanceTimersByTimeAsync(REFRESH_MIN_INTERVAL_MS + 1)
    server.online = false
    await expect(sync.refresh()).resolves.toBeUndefined()
    expect(surahStats(store.get(), 2).read).toBe(5)
    sync.stop()
    server.online = true
    const gets = server.gets
    await vi.advanceTimersByTimeAsync(REFRESH_MIN_INTERVAL_MS + 1)
    await sync.refresh()
    expect(server.gets).toBe(gets)
  })
})

describe('authApi', () => {
  const res = (status, body, type = 'application/json') => ({ ok: status < 400, status, headers: { get: () => type }, json: async () => body })
  it('getClientId: the id when configured, null when absent / server down / SPA-fallback HTML', async () => {
    expect(await createApi(async () => res(200, { googleClientId: 'abc.apps' })).getClientId()).toBe('abc.apps')
    expect(await createApi(async () => res(200, { googleClientId: null })).getClientId()).toBeNull()
    expect(await createApi(async () => res(200, '<html>', 'text/html')).getClientId()).toBeNull()
    expect(await createApi(async () => { throw new TypeError('down') }).getClientId()).toBeNull()
    expect(await createApi(async () => res(502, { error: 'bad gateway' })).getClientId()).toBeNull()
  })
  it('getMe: user, null on 401, throws on a server error', async () => {
    expect(await createApi(async () => res(200, { user: { name: 'A' } })).getMe()).toEqual({ name: 'A' })
    expect(await createApi(async () => res(401, { error: 'x' })).getMe()).toBeNull()
    await expect(createApi(async () => res(500, { error: 'x' })).getMe()).rejects.toThrow()
  })
  it('putProgress: same-origin, JSON body, keepalive only for small bodies', async () => {
    const calls = []
    const api = createApi(async (url, init) => { calls.push([url, init]); return res(200, {}) })
    await api.putProgress({ v: 1 }, { keepalive: true })
    await api.putProgress({ pad: 'x'.repeat(70_000) }, { keepalive: true })
    expect(calls[0][0]).toBe('/api/progress')
    expect(calls[0][1]).toMatchObject({ method: 'PUT', credentials: 'same-origin', keepalive: true, body: '{"v":1}' })
    expect(calls[1][1].keepalive).toBe(false)
  })
})
