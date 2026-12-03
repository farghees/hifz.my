import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { PLAYLIST_KEY, addItems, clearItems, createPlaylistStore, emptyPlaylist, mergePlaylists, setRepeat, setShuffle } from '../playlist.js'
import { rangeItem, surahItem } from './playlistItems.js'
import { ApiError, createApi } from './authApi.js'
import { REFRESH_MIN_INTERVAL_MS, combineStatus, sameDoc } from './syncProgress.js'
import { clearLocalPlaylist, createPlaylistSync } from './syncPlaylist.js'

const mem = () => {
  const m = new Map()
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k) }
}
const ids = (p) => p.items.map((i) => i.id)
const list = (t, ...surahs) => addItems(emptyPlaylist(), surahs.map(surahItem), t)

/** A fake server holding one playlist and merging PUTs the way the real one does. */
function fakeServer(initial = emptyPlaylist()) {
  const srv = {
    doc: initial,
    online: true,
    status: 0,
    puts: [],
    gets: 0,
    keepalives: [],
    api: {
      async getPlaylist() {
        srv.gets += 1
        srv.check()
        return srv.doc
      },
      async putPlaylist(doc, { keepalive = false } = {}) {
        srv.check()
        srv.puts.push(doc)
        srv.keepalives.push(keepalive)
        srv.doc = mergePlaylists(srv.doc, doc)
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
  const store = createPlaylistStore(mem())
  const statuses = []
  const onUnauthorized = vi.fn()
  const sync = createPlaylistSync({ store, api: server.api, onStatus: (s) => statuses.push(s), onUnauthorized, ...opts })
  return { store, sync, statuses, onUnauthorized }
}

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

describe('playlist: login / app-load sync', () => {
  it('a guest with a fresh device adopts the account playlist and does not echo it back', async () => {
    const server = fakeServer(list(100, 18, 36))
    const { store, sync, statuses } = setup(server)
    await sync.start()
    expect(ids(store.get())).toEqual(['s18', 's36'])
    await vi.advanceTimersByTimeAsync(20_000)
    expect(server.puts).toHaveLength(1) // only the initial PUT, adopted data is not a "new local change"
    expect(statuses.at(-1)).toBe('synced')
    sync.stop()
  })

  it('a guest list newer than the account list wins and is pushed to the account', async () => {
    const server = fakeServer(list(100, 1, 2))
    const { store, sync } = setup(server)
    store.update((p) => addItems(p, [surahItem(67), rangeItem(2, 285, 286)], 500))
    await sync.start()
    expect(ids(store.get())).toEqual(['s67', 'r2:285-286'])
    expect(sameDoc(server.doc, store.get())).toBe(true)
    sync.stop()
  })

  it('an account list newer than the guest list wins locally', async () => {
    const server = fakeServer(list(900, 5))
    const { store, sync } = setup(server)
    store.update((p) => addItems(p, [surahItem(67)], 500))
    await sync.start()
    expect(ids(store.get())).toEqual(['s5'])
    expect(ids(server.doc)).toEqual(['s5'])
    sync.stop()
  })

  it('an empty guest list never wipes the account list, an empty account takes the guest list', async () => {
    const a = fakeServer(list(100, 9))
    const x = setup(a)
    await x.sync.start()
    expect(ids(x.store.get())).toEqual(['s9'])
    x.sync.stop()

    const b = fakeServer()
    const y = setup(b)
    y.store.update((p) => addItems(p, [surahItem(3)], 50))
    await y.sync.start()
    expect(ids(b.doc)).toEqual(['s3'])
    y.sync.stop()
  })
})

describe('playlist: a new device cannot wipe the account list', () => {
  it('toggling shuffle before signing in makes the local copy newer, but the account items survive login and stay on the server', async () => {
    const server = fakeServer(list(100, 18, 36))
    const { store, sync } = setup(server)
    store.update((p) => setShuffle(p, true, 5000)) // guest on a fresh device, no items
    await sync.start()
    expect(ids(store.get())).toEqual(['s18', 's36'])
    expect(store.get().shuffle).toBe(true)
    expect(ids(server.doc)).toEqual(['s18', 's36'])
    expect(server.doc.shuffle).toBe(true)
    sync.stop()
  })

  it('a first GET that fails does not let the later PUT of an empty fresh document wipe the account', async () => {
    const server = fakeServer(list(100, 18))
    server.online = false
    const { store, sync } = setup(server)
    store.update((p) => setShuffle(p, true, 5000))
    await sync.start()
    server.online = true
    await vi.advanceTimersByTimeAsync(10_000)
    expect(ids(server.doc)).toEqual(['s18'])
    expect(ids(store.get())).toEqual(['s18'])
    sync.stop()
  })

  it('emptying a list while signed in still reaches the account (deliberate clears are not undone)', async () => {
    const server = fakeServer(list(100, 1, 2))
    const { store, sync } = setup(server)
    await sync.start()
    store.update((p) => clearItems(p, 9000))
    await vi.advanceTimersByTimeAsync(3100)
    expect(server.doc.items).toEqual([])
    expect(store.get().items).toEqual([])
    sync.stop()
  })
})

describe('playlist: pushing local changes', () => {
  it('sends a change ~3 s after it happens, coalescing several edits into one PUT', async () => {
    const server = fakeServer()
    const { store, sync } = setup(server)
    await sync.start()
    server.puts.length = 0
    store.update((p) => addItems(p, [surahItem(1)], 1000))
    await vi.advanceTimersByTimeAsync(1500)
    store.update((p) => setRepeat(p, true, 1001))
    await vi.advanceTimersByTimeAsync(1400)
    expect(server.puts).toHaveLength(0)
    await vi.advanceTimersByTimeAsync(300)
    expect(server.puts).toHaveLength(1)
    expect(ids(server.doc)).toEqual(['s1'])
    expect(server.doc.repeat).toBe(true)
    sync.stop()
  })

  it('removing everything is a change too: the clear reaches the server and sticks', async () => {
    const server = fakeServer(list(100, 1, 2))
    const { store, sync } = setup(server)
    await sync.start()
    store.update((p) => clearItems(p, 5000))
    await vi.advanceTimersByTimeAsync(3100)
    expect(server.doc.items).toEqual([])
    expect(store.get().items).toEqual([])
    sync.stop()
  })

  it('flush() pushes immediately with keepalive and cancels the pending timer', async () => {
    const server = fakeServer()
    const { store, sync } = setup(server)
    await sync.start()
    server.puts.length = 0
    server.keepalives.length = 0
    store.update((p) => addItems(p, [surahItem(9)], 3000))
    await sync.flush({ keepalive: true })
    expect(server.puts).toHaveLength(1)
    expect(server.keepalives).toEqual([true])
    await vi.advanceTimersByTimeAsync(10_000)
    expect(server.puts).toHaveLength(1)
    await sync.flush({ keepalive: true })
    expect(server.puts).toHaveLength(1) // nothing pending -> no request
    sync.stop()
  })

  it('adopts a newer playlist another device pushed in the meantime', async () => {
    const server = fakeServer()
    const { store, sync } = setup(server)
    await sync.start()
    server.doc = list(7000, 4, 5) // other device
    store.update((p) => setRepeat(p, true, 6000)) // older local edit
    await vi.advanceTimersByTimeAsync(3100)
    expect(ids(store.get())).toEqual(['s4', 's5'])
    sync.stop()
  })
})

describe('playlist: failures never lose local data', () => {
  it('offline: the local list stays, status is "error", retried with back-off, then converges', async () => {
    const server = fakeServer()
    const { store, sync, statuses } = setup(server)
    await sync.start()
    server.online = false
    store.update((p) => addItems(p, [surahItem(2)], 100))
    await vi.advanceTimersByTimeAsync(3100)
    expect(statuses.at(-1)).toBe('error')
    expect(ids(store.get())).toEqual(['s2'])
    server.online = true
    await vi.advanceTimersByTimeAsync(130_000)
    expect(statuses.at(-1)).toBe('synced')
    expect(ids(server.doc)).toEqual(['s2'])
    sync.stop()
  })

  it('a 401 stops syncing, tells the app, and leaves the local list alone', async () => {
    const server = fakeServer()
    const { store, sync, onUnauthorized } = setup(server)
    await sync.start()
    server.status = 401
    store.update((p) => addItems(p, [surahItem(2)], 100))
    await vi.advanceTimersByTimeAsync(3100)
    expect(onUnauthorized).toHaveBeenCalledTimes(1)
    const before = server.puts.length
    store.update((p) => addItems(p, [surahItem(3)], 101))
    await vi.advanceTimersByTimeAsync(20_000)
    expect(server.puts).toHaveLength(before)
    expect(ids(store.get())).toEqual(['s2', 's3'])
  })

  it('stop() (sign-out) stops pushing; the local list stays', async () => {
    const server = fakeServer()
    const { store, sync } = setup(server)
    await sync.start()
    sync.stop()
    server.puts.length = 0
    store.update((p) => addItems(p, [surahItem(2)], 100))
    await vi.advanceTimersByTimeAsync(20_000)
    expect(server.puts).toHaveLength(0)
    expect(ids(store.get())).toEqual(['s2'])
  })
})

describe('authApi playlist calls', () => {
  const res = (status, body) => ({ ok: status < 400, status, headers: { get: () => 'application/json' }, json: async () => body })
  it('getPlaylist GETs /api/playlist; putPlaylist PUTs the document same-origin, keepalive only for small bodies', async () => {
    const calls = []
    const api = createApi(async (url, init) => { calls.push([url, init]); return res(200, { v: 2 }) })
    await api.getPlaylist()
    await api.putPlaylist({ v: 2 }, { keepalive: true })
    await api.putPlaylist({ pad: 'x'.repeat(70_000) }, { keepalive: true })
    expect(calls[0][0]).toBe('/api/playlist')
    expect(calls[0][1].method).toBe('GET')
    expect(calls[1][0]).toBe('/api/playlist')
    expect(calls[1][1]).toMatchObject({ method: 'PUT', credentials: 'same-origin', keepalive: true, body: '{"v":2}' })
    expect(calls[2][1].keepalive).toBe(false)
  })
})

describe('combineStatus (progress + playlist side by side)', () => {
  it('error beats syncing beats synced; idle until every sync reported', () => {
    expect(combineStatus('synced', 'error')).toBe('error')
    expect(combineStatus('syncing', 'error')).toBe('error')
    expect(combineStatus('synced', 'syncing')).toBe('syncing')
    expect(combineStatus('synced', 'synced')).toBe('synced')
    expect(combineStatus('idle', 'synced')).toBe('idle')
    expect(combineStatus('idle', 'idle')).toBe('idle')
    expect(combineStatus()).toBe('idle')
  })
})

describe('refresh() on focus', () => {
  it('pulls what another device changed while this tab was in the background', async () => {
    const server = fakeServer()
    const { store, sync } = setup(server)
    await sync.start()
    server.doc = list(Date.now() + 1, 4, 5)
    await vi.advanceTimersByTimeAsync(REFRESH_MIN_INTERVAL_MS + 1)
    await sync.refresh()
    expect(ids(store.get())).toEqual(['s4', 's5'])
    await vi.advanceTimersByTimeAsync(20_000)
    expect(server.puts).toHaveLength(1) // adopting is not echoed back as a local change
    sync.stop()
  })

  it('is throttled to once per 30 s (start() counts as a refresh); failures also wait out the window', async () => {
    const server = fakeServer()
    const { sync } = setup(server)
    await sync.start()
    expect(server.gets).toBe(1)
    await sync.refresh()
    expect(server.gets).toBe(1) // just synced
    await vi.advanceTimersByTimeAsync(REFRESH_MIN_INTERVAL_MS - 1)
    await sync.refresh()
    expect(server.gets).toBe(1)
    await vi.advanceTimersByTimeAsync(2)
    await sync.refresh()
    expect(server.gets).toBe(2)
    await sync.refresh()
    expect(server.gets).toBe(2)
    server.online = false
    await vi.advanceTimersByTimeAsync(REFRESH_MIN_INTERVAL_MS + 1)
    await sync.refresh() // fails quietly
    server.online = true
    await sync.refresh()
    expect(server.gets).toBe(3) // the failed attempt used up the window
    sync.stop()
  })

  it('keeps an unsent local edit (newer than the account copy) and sends it', async () => {
    const server = fakeServer()
    const { store, sync } = setup(server)
    await sync.start()
    server.doc = list(1000, 4)
    store.update((p) => addItems(p, [surahItem(9)], Date.now() + 5000))
    await vi.advanceTimersByTimeAsync(REFRESH_MIN_INTERVAL_MS + 1)
    await sync.refresh()
    expect(ids(store.get())).toEqual(['s9'])
    await vi.advanceTimersByTimeAsync(5000)
    expect(ids(server.doc)).toEqual(['s9'])
    sync.stop()
  })

  it('does nothing before start() or after stop(), and a network failure keeps status and local data', async () => {
    const server = fakeServer(list(1, 3))
    const { store, sync, statuses } = setup(server)
    await sync.refresh()
    expect(server.gets).toBe(0)
    await sync.start()
    const before = statuses.length
    await vi.advanceTimersByTimeAsync(REFRESH_MIN_INTERVAL_MS + 1)
    server.online = false
    await sync.refresh()
    expect(statuses).toHaveLength(before) // no "error" flicker from a background refresh
    expect(ids(store.get())).toEqual(['s3'])
    sync.stop()
    server.online = true
    await vi.advanceTimersByTimeAsync(REFRESH_MIN_INTERVAL_MS + 1)
    const gets = server.gets
    await sync.refresh()
    expect(server.gets).toBe(gets)
  })

  it('a 401 on refresh stops syncing and tells the app', async () => {
    const server = fakeServer()
    const { sync, onUnauthorized } = setup(server)
    await sync.start()
    await vi.advanceTimersByTimeAsync(REFRESH_MIN_INTERVAL_MS + 1)
    server.status = 401
    await sync.refresh()
    expect(onUnauthorized).toHaveBeenCalledTimes(1)
  })

  it('skips while a push is in flight (the push answer already carries the server state)', async () => {
    const server = fakeServer()
    const { store, sync } = setup(server)
    await sync.start()
    await vi.advanceTimersByTimeAsync(REFRESH_MIN_INTERVAL_MS + 1)
    const real = server.api.putPlaylist
    let release
    server.api.putPlaylist = (doc, o) => new Promise((r) => { release = () => r(real(doc, o)) })
    store.update((p) => addItems(p, [surahItem(2)], Date.now()))
    await vi.advanceTimersByTimeAsync(3100)
    const gets = server.gets
    await sync.refresh()
    expect(server.gets).toBe(gets)
    server.api.putPlaylist = real
    release()
    await vi.advanceTimersByTimeAsync(10)
    sync.stop()
  })
})

describe('playlist: sign-out and account switch on one browser', () => {
  // One browser = one store (like usePlaylist.js). X's list is the most recently edited one; Y's is older.
  const browser = () => {
    const storage = mem()
    return { storage, store: createPlaylistStore(storage) }
  }
  const signIn = async (store, server) => {
    const sync = createPlaylistSync({ store, api: server.api })
    await sync.start()
    return sync
  }

  it('WITHOUT a reset the previous account\'s list leaks into the next account and overwrites it (the reported bug)', async () => {
    const { store } = browser()
    const x = fakeServer(list(900, 18, 36))
    const y = fakeServer(list(100, 5))
    ;(await signIn(store, x)).stop() // sign out, the old behaviour: the store is simply left as it is
    const sy = await signIn(store, y)
    expect(ids(y.doc)).toEqual(['s18', 's36']) // Y's own list is gone, replaced by X's
    sy.stop()
  })

  it('after clearLocalPlaylist the next account keeps and sees only its own list, and its server copy is untouched', async () => {
    const { store } = browser()
    const x = fakeServer(list(900, 18, 36))
    const y = fakeServer(list(100, 5))
    const sx = await signIn(store, x)
    expect(ids(store.get())).toEqual(['s18', 's36'])
    sx.stop()
    clearLocalPlaylist(store)
    expect(ids(store.get())).toEqual([])

    const sy = await signIn(store, y)
    expect(ids(store.get())).toEqual(['s5'])
    expect(ids(y.doc)).toEqual(['s5'])
    expect(ids(x.doc)).toEqual(['s18', 's36'])
    sy.stop()
  })

  it('the same account signing back in gets its list back: the reset is not a deliberate clear and never wipes the server list', async () => {
    const { store } = browser()
    const x = fakeServer(list(900, 18, 36))
    const sx = await signIn(store, x)
    sx.stop()
    clearLocalPlaylist(store)
    expect(store.get().clearedAt).toBe(0)
    expect(store.get().updatedAt).toBe(0)

    const sx2 = await signIn(store, x)
    expect(ids(store.get())).toEqual(['s18', 's36'])
    expect(ids(x.doc)).toEqual(['s18', 's36'])
    sx2.stop()
  })

  it('the reset reaches localStorage immediately (no debounce), and an account with no list starts empty rather than inheriting one', async () => {
    const { store, storage } = browser()
    const x = fakeServer(list(900, 18, 36))
    ;(await signIn(store, x)).stop()
    store.flush()
    expect(JSON.parse(storage.getItem(PLAYLIST_KEY)).items).toHaveLength(2)
    clearLocalPlaylist(store)
    expect(JSON.parse(storage.getItem(PLAYLIST_KEY)).items).toEqual([]) // no timer advanced: written synchronously
    expect(ids(createPlaylistStore(storage).get())).toEqual([]) // a reload sees a clean guest list

    const fresh = fakeServer() // account Z has never saved a list
    const sz = await signIn(store, fresh)
    expect(ids(store.get())).toEqual([])
    expect(ids(fresh.doc)).toEqual([])
    sz.stop()
  })

  it('the reset does not push: a stopped sync sends nothing for it', async () => {
    const { store } = browser()
    const x = fakeServer(list(900, 18))
    const sx = await signIn(store, x)
    const puts = x.puts.length
    sx.stop()
    clearLocalPlaylist(store)
    await vi.advanceTimersByTimeAsync(20_000)
    expect(x.puts).toHaveLength(puts)
  })
})
