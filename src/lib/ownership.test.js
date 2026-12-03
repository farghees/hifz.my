// The sign-in rules for the local copy of each synced document, by who owns it (see lib/owner.js):
//   same account -> today's merge; guest copy -> union into the account; another account's copy -> dropped.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { addItems, clearItems, createPlaylistStore, emptyPlaylist, mergePlaylists, removeItem } from '../playlist.js'
import { createProgressStore, emptyProgress, markAyahs, mergeProgress, setBookmark, surahStats } from '../progress.js'
import { ApiError } from './authApi.js'
import { GUEST, PLAYLIST_OWNER_KEY, PROGRESS_OWNER_KEY, ownerFor, readOwner } from './owner.js'
import { rangeItem, surahItem } from './playlistItems.js'
import { STARTER } from './playlistLogic.js'
import { clearLocalPlaylist, createPlaylistSync } from './syncPlaylist.js'
import { clearLocalProgress, createProgressSync } from './syncProgress.js'

const mem = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k) } }
const ids = (p) => p.items.map((i) => i.id)
const list = (t, ...surahs) => addItems(emptyPlaylist(), surahs.map(surahItem), t)

/** Fake account: one document per kind, merged on PUT like server/app.js does. */
function account(playlist = emptyPlaylist(), progress = emptyProgress()) {
  const srv = {
    playlist, progress, online: true, status: 0, calls: [],
    check() { if (!srv.online) throw new TypeError('network down'); if (srv.status) throw new ApiError(srv.status, 'nope') },
    api: {
      async getPlaylist() { srv.calls.push('GET playlist'); srv.check(); return srv.playlist },
      async putPlaylist(doc) { srv.calls.push('PUT playlist'); srv.check(); return (srv.playlist = mergePlaylists(srv.playlist, doc)) },
      async getProgress() { srv.calls.push('GET progress'); srv.check(); return srv.progress },
      async putProgress(doc) { srv.calls.push('PUT progress'); srv.check(); return (srv.progress = mergeProgress(srv.progress, doc)) },
    },
  }
  return srv
}

/** One browser: a localStorage, the two stores, owner tags. */
function browser({ owner } = {}) {
  const storage = mem()
  if (owner) { storage.setItem(PLAYLIST_OWNER_KEY, JSON.stringify(owner)); storage.setItem(PROGRESS_OWNER_KEY, JSON.stringify(owner)) }
  const playlist = createPlaylistStore(storage)
  const progress = createProgressStore(storage, { debounceMs: 1 })
  const b = {
    storage, playlist, progress,
    ownerOf: (key) => readOwner(key, storage),
    syncs: [],
    async signIn(srv, sub, opts = {}) {
      const p = createPlaylistSync({ store: playlist, api: srv.api, owner: ownerFor(PLAYLIST_OWNER_KEY, sub, storage), ...opts })
      const g = createProgressSync({ store: progress, api: srv.api, owner: ownerFor(PROGRESS_OWNER_KEY, sub, storage), ...opts })
      b.syncs = [p, g]
      await Promise.all([p.start(), g.start()])
      return b.syncs
    },
    signOut() {
      b.syncs.forEach((s) => s.stop())
      b.syncs = []
      clearLocalPlaylist(playlist, PLAYLIST_OWNER_KEY, storage)
      clearLocalProgress(progress, PROGRESS_OWNER_KEY, storage)
    },
  }
  return b
}

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

describe('playlist: guest copy signs in -> union into the account', () => {
  it("the owner's scenario: account [18,36,67,112], sign out, add 1 as a guest, sign in again -> all five on the server", async () => {
    const acc = account(list(900, 18, 36, 67, 112))
    const b = browser()
    await b.signIn(acc, 'A')
    expect(ids(b.playlist.get())).toEqual(['s18', 's36', 's67', 's112'])
    b.signOut()
    expect(ids(b.playlist.get())).toEqual([])
    b.playlist.update((p) => addItems(p, [surahItem(1)], 1000)) // newer than the account list: used to replace it
    await b.signIn(acc, 'A')
    expect(ids(acc.playlist)).toEqual(['s18', 's36', 's67', 's112', 's1']) // the account's items first, then the guest's
    expect(ids(b.playlist.get())).toEqual(['s18', 's36', 's67', 's112', 's1'])
  })

  it('an OLDER guest list is not dropped either, and an item both have is not doubled', async () => {
    const acc = account(list(900, 5, 6))
    const b = browser()
    b.playlist.update((p) => addItems(p, [surahItem(6), rangeItem(2, 285, 286), surahItem(9)], 100))
    await b.signIn(acc, 'A')
    expect(ids(acc.playlist)).toEqual(['s5', 's6', 'r2:285-286', 's9'])
  })

  it("the guest's clearedAt is ignored: a guest who emptied their list does not empty the account", async () => {
    const acc = account(list(100, 5, 6))
    const b = browser()
    b.playlist.update((p) => clearItems(addItems(p, [surahItem(1)], 500), 600)) // guest added then cleared, at a later time
    await b.signIn(acc, 'A')
    expect(ids(acc.playlist)).toEqual(['s5', 's6'])
    expect(ids(b.playlist.get())).toEqual(['s5', 's6'])
  })

  it('a guest with nothing adds nothing: the account list is adopted and not rewritten', async () => {
    const acc = account(list(900, 5, 6))
    const b = browser()
    await b.signIn(acc, 'A')
    expect(acc.playlist.updatedAt).toBe(900)
    expect(ids(b.playlist.get())).toEqual(['s5', 's6'])
  })

  it('an account that never saved a list takes the guest list', async () => {
    const acc = account()
    const b = browser()
    b.playlist.update((p) => addItems(p, [surahItem(67), surahItem(1)], 500))
    await b.signIn(acc, 'A')
    expect(ids(acc.playlist)).toEqual(['s67', 's1'])
  })

  it('migration: a copy with no tag at all (saved before tagging existed) is treated as a guest copy', async () => {
    const acc = account(list(900, 5))
    const b = browser() // no tag in storage
    expect(b.ownerOf(PLAYLIST_OWNER_KEY)).toBe(GUEST)
    b.playlist.update((p) => addItems(p, [surahItem(1)], 1000))
    await b.signIn(acc, 'A')
    expect(ids(acc.playlist)).toEqual(['s5', 's1'])
  })

  it('after the first pull the copy is tagged with the account sub, and later merges are the normal ones', async () => {
    const acc = account(list(900, 5, 6))
    const b = browser()
    await b.signIn(acc, 'A')
    expect(b.ownerOf(PLAYLIST_OWNER_KEY)).toBe('A')
    expect(b.ownerOf(PROGRESS_OWNER_KEY)).toBe('A')
    // an item removed on this (now account-owned) copy stays removed: a reload must not re-union it from the server
    b.playlist.update((p) => removeItem(p, 's5', 2000))
    b.syncs.forEach((s) => s.stop())
    await b.signIn(acc, 'A')
    expect(ids(b.playlist.get())).toEqual(['s6'])
    expect(ids(acc.playlist)).toEqual(['s6'])
  })

  it('the first pull failing: nothing is PUT before the union has happened, the copy stays untagged, and it converges later', async () => {
    const acc = account(list(900, 5))
    acc.online = false
    const b = browser()
    b.playlist.update((p) => addItems(p, [surahItem(1)], 1000))
    await b.signIn(acc, 'A')
    expect(b.ownerOf(PLAYLIST_OWNER_KEY)).toBe(GUEST)
    expect(acc.calls.filter((c) => c.startsWith('PUT'))).toEqual([])
    acc.online = true
    await vi.advanceTimersByTimeAsync(20_000)
    expect(ids(acc.playlist)).toEqual(['s5', 's1']) // union, not newer-wins
    expect(b.ownerOf(PLAYLIST_OWNER_KEY)).toBe('A')
    b.syncs.forEach((s) => s.stop())
  })
})

describe('playlist: same account keeps today\'s rules', () => {
  it('newer wins, including a deliberate clear after the account list', async () => {
    const acc = account(list(900, 5, 6))
    const b = browser({ owner: 'A' })
    b.playlist.update((p) => clearItems(addItems(p, [surahItem(1)], 1000), 1100)) // cleared on this device after the server's last edit
    await b.signIn(acc, 'A')
    expect(ids(acc.playlist)).toEqual([])
    expect(ids(b.playlist.get())).toEqual([])
  })

  it('an older local list loses to a newer account list', async () => {
    const acc = account(list(900, 5))
    const b = browser({ owner: 'A' })
    b.playlist.update((p) => addItems(p, [surahItem(1)], 100))
    await b.signIn(acc, 'A')
    expect(ids(b.playlist.get())).toEqual(['s5'])
  })

  it("session expiry: unsent edits stay, tagged with the old owner, and the same account's next sign-in merges them", async () => {
    const acc = account(list(900, 5))
    const b = browser()
    const onUnauthorized = vi.fn()
    await b.signIn(acc, 'A', { onUnauthorized })
    acc.status = 401
    b.playlist.update((p) => addItems(p, [surahItem(1)], 1000))
    await vi.advanceTimersByTimeAsync(3100)
    expect(onUnauthorized).toHaveBeenCalled()
    expect(ids(b.playlist.get())).toEqual(['s5', 's1']) // kept
    expect(b.ownerOf(PLAYLIST_OWNER_KEY)).toBe('A') // still the old owner's
    acc.status = 0
    await b.signIn(acc, 'A')
    expect(ids(acc.playlist)).toEqual(['s5', 's1']) // newer wins: the unsent edit reaches the account
  })
})

describe('playlist: another account\'s copy is dropped', () => {
  it('the local copy never reaches the new account; its server copy is taken, and the old account is untouched', async () => {
    const accA = account(list(900, 18, 36))
    const accB = account(list(100, 5))
    const b = browser()
    await b.signIn(accA, 'A')
    b.syncs.forEach((s) => s.stop()) // session expired: no sign-out reset ran
    expect(b.ownerOf(PLAYLIST_OWNER_KEY)).toBe('A')
    await b.signIn(accB, 'B')
    expect(ids(b.playlist.get())).toEqual(['s5'])
    expect(ids(accB.playlist)).toEqual(['s5'])
    expect(ids(accA.playlist)).toEqual(['s18', 's36'])
    expect(b.ownerOf(PLAYLIST_OWNER_KEY)).toBe('B')
  })

  it("unsent edits of a session that expired are dropped when ANOTHER account signs in", async () => {
    const accA = account(list(900, 5))
    const accB = account()
    const b = browser()
    await b.signIn(accA, 'A', { onUnauthorized: () => {} })
    accA.status = 401
    b.playlist.update((p) => addItems(p, [surahItem(1)], 1000))
    await vi.advanceTimersByTimeAsync(3100)
    await b.signIn(accB, 'B')
    expect(ids(b.playlist.get())).toEqual([])
    expect(ids(accB.playlist)).toEqual([]) // nothing of A's leaks into B
  })

  it("the other account's copy is dropped even when it is NEWER than the new account's list (the old bug)", async () => {
    const accB = account(list(100, 5))
    const b = browser({ owner: 'A' })
    b.playlist.update((p) => addItems(p, [surahItem(18), surahItem(36)], 5000))
    await b.signIn(accB, 'B')
    expect(ids(accB.playlist)).toEqual(['s5'])
  })
})

describe('progress + bookmarks follow the same rules', () => {
  const sampleGuest = (b) => {
    b.progress.update((p) => setBookmark(markAyahs(p, 'read', 2, 1, 10, 100), 112, 2, 2, true, 110))
  }
  const accountProgress = () => setBookmark(markAyahs(emptyProgress(), 'read', 2, 8, 30, 200), 18, 5, 5, true, 210)

  it('guest copy: union (reading ranges and bookmarks of both are kept)', async () => {
    const acc = account(emptyPlaylist(), accountProgress())
    const b = browser()
    sampleGuest(b)
    await b.signIn(acc, 'A')
    expect(surahStats(b.progress.get(), 2).read).toBe(30)
    expect(Object.keys(b.progress.get().bookmarks).sort()).toEqual(['112:2', '18:5'])
    expect(Object.keys(acc.progress.bookmarks).sort()).toEqual(['112:2', '18:5'])
    expect(b.ownerOf(PROGRESS_OWNER_KEY)).toBe('A')
  })

  it('migration: untagged existing progress is a guest copy and is unioned, not dropped', async () => {
    const acc = account(emptyPlaylist(), accountProgress())
    const b = browser() // never tagged
    sampleGuest(b)
    await b.signIn(acc, 'A')
    expect(acc.progress.bookmarks['112:2']).toBeTruthy()
    expect(surahStats(acc.progress, 2).read).toBe(30)
  })

  it('same account: the usual merge', async () => {
    const acc = account(emptyPlaylist(), accountProgress())
    const b = browser({ owner: 'A' })
    sampleGuest(b)
    await b.signIn(acc, 'A')
    expect(surahStats(b.progress.get(), 2).read).toBe(30)
    expect(b.progress.get().bookmarks['112:2']).toBeTruthy()
  })

  it('another account: the local reading progress and bookmarks are dropped, the server copy is taken, nothing is pushed for the old data', async () => {
    const acc = account(emptyPlaylist(), accountProgress())
    const b = browser({ owner: 'OTHER' })
    sampleGuest(b)
    await b.signIn(acc, 'A')
    expect(b.progress.get().bookmarks['112:2']).toBeUndefined()
    expect(acc.progress.bookmarks['112:2']).toBeUndefined()
    expect(surahStats(b.progress.get(), 2).read).toBe(23) // only the account's 8..30
    expect(b.ownerOf(PROGRESS_OWNER_KEY)).toBe('A')
  })

  it('sign-out resets progress + bookmarks, writes them through at once, pushes nothing and leaves the server alone', async () => {
    const acc = account(list(900, 5), accountProgress())
    const b = browser()
    await b.signIn(acc, 'A')
    const before = acc.calls.length
    const serverBefore = JSON.stringify([acc.playlist, acc.progress])
    b.signOut()
    await vi.advanceTimersByTimeAsync(30_000)
    expect(JSON.parse(b.storage.getItem('hifz.full.progress.v1')).bookmarks).toEqual({})
    expect(ids(createPlaylistStore(b.storage).get())).toEqual([])
    expect(createProgressStore(b.storage).get()).toMatchObject({ lastRead: null, surahs: {}, bookmarks: {} })
    expect(b.ownerOf(PROGRESS_OWNER_KEY)).toBe(GUEST)
    expect(b.ownerOf(PLAYLIST_OWNER_KEY)).toBe(GUEST)
    expect(acc.calls).toHaveLength(before)
    expect(JSON.stringify([acc.playlist, acc.progress])).toBe(serverBefore)
  })

  it('sign out then the same account again: its progress comes back, a guest\'s new reading is added to it', async () => {
    const acc = account(emptyPlaylist(), accountProgress())
    const b = browser()
    await b.signIn(acc, 'A')
    b.signOut()
    b.progress.update((p) => markAyahs(p, 'read', 3, 1, 5, 300))
    await b.signIn(acc, 'A')
    expect(surahStats(acc.progress, 2).read).toBe(23)
    expect(surahStats(acc.progress, 3).read).toBe(5)
    expect(acc.progress.bookmarks['18:5']).toBeTruthy()
  })
})

describe('the starter and account sync', () => {
  const starterIds = STARTER.map((i) => i.id)
  const addStarter = (b, t = 5000) => b.playlist.update((p) => addItems(p, [...STARTER], t))

  it("a guest who accepted the starter and signs in to an account that has its own list: the account's list is untouched", async () => {
    const mine = addItems(emptyPlaylist(), [rangeItem(2, 285, 286), surahItem(67), surahItem(1)], 900) // 36, 44, ... removed by the owner earlier
    const acc = account(mine)
    const b = browser()
    addStarter(b)
    await b.signIn(acc, 'A')
    expect(ids(acc.playlist)).toEqual(['r2:285-286', 's67', 's1'])
    expect(acc.playlist.updatedAt).toBe(900) // not even rewritten
    expect(ids(b.playlist.get())).toEqual(['r2:285-286', 's67', 's1'])
  })

  it('a new account (never saved a list) gets the accepted starter, once, in order, and the server agrees', async () => {
    const acc = account()
    const b = browser()
    addStarter(b)
    await b.signIn(acc, 'A')
    expect(ids(acc.playlist)).toEqual(starterIds)
    b.syncs.forEach((s) => s.stop())
    await b.signIn(acc, 'A') // a reload: no duplicates
    expect(ids(acc.playlist)).toEqual(starterIds)
  })

  it('signed in, an empty account list: the starter is added as a normal edit and syncs like one', async () => {
    const acc = account()
    const b = browser()
    await b.signIn(acc, 'A')
    b.playlist.update((p) => addItems(p, [...STARTER], 5000))
    await vi.advanceTimersByTimeAsync(3100)
    expect(ids(acc.playlist)).toEqual(starterIds)
    b.syncs.forEach((s) => s.stop())
  })

  it("sign-out does not take the starter (or anything) from the account, and a signed-out starter is a guest copy again", async () => {
    const acc = account(addItems(emptyPlaylist(), STARTER.slice(0, 3), 900))
    const b = browser()
    await b.signIn(acc, 'A')
    b.signOut()
    expect(ids(acc.playlist)).toEqual(starterIds.slice(0, 3))
    addStarter(b)
    await b.signIn(acc, 'A')
    expect(ids(acc.playlist)).toEqual(starterIds.slice(0, 3)) // the untouched starter does not resurrect the 5 the account does not have
  })
})

describe('resume point (progress.lastRead) follows the account', () => {
  const read = (b) => b.progress.get().lastRead
  const lastRead = (surah, ayah, t) => ({ ...emptyProgress(), updatedAt: t, lastRead: { surah, ayah, t, via: 'read' } })

  it('a new device (empty guest copy) signs in and resumes at the account\'s last surah and verse', async () => {
    const acc = account(emptyPlaylist(), lastRead(18, 5, 900))
    const b = browser()
    await b.signIn(acc, 'A')
    expect(read(b)).toMatchObject({ surah: 18, ayah: 5 })
  })

  it('the more recent of the two devices wins, in both directions, and the other device gets it on its next pull', async () => {
    const acc = account(emptyPlaylist(), lastRead(18, 5, 900))
    const phone = browser({ owner: 'A' })
    phone.progress.update((p) => ({ ...p, lastRead: { surah: 67, ayah: 3, t: 2000, via: 'listen' }, updatedAt: 2000 }))
    await phone.signIn(acc, 'A')
    expect(read(phone)).toMatchObject({ surah: 67, ayah: 3 })
    expect(acc.progress.lastRead).toMatchObject({ surah: 67, ayah: 3 })
    const laptop = browser({ owner: 'A' })
    laptop.progress.update((p) => ({ ...p, lastRead: { surah: 2, ayah: 1, t: 1000, via: 'read' }, updatedAt: 1000 })) // older
    await laptop.signIn(acc, 'A')
    expect(read(laptop)).toMatchObject({ surah: 67, ayah: 3 })
    phone.syncs.forEach((s) => s.stop())
    laptop.syncs.forEach((s) => s.stop())
  })

  it('a guest who read something before signing in keeps it when it is newer, and the account keeps its own when it is newer', async () => {
    const a1 = account(emptyPlaylist(), lastRead(18, 5, 900))
    const g1 = browser()
    g1.progress.update((p) => ({ ...p, lastRead: { surah: 36, ayah: 9, t: 5000, via: 'read' }, updatedAt: 5000 }))
    await g1.signIn(a1, 'A')
    expect(read(g1)).toMatchObject({ surah: 36, ayah: 9 })
    const a2 = account(emptyPlaylist(), lastRead(18, 5, 9000))
    const g2 = browser()
    g2.progress.update((p) => ({ ...p, lastRead: { surah: 36, ayah: 9, t: 5000, via: 'read' }, updatedAt: 5000 }))
    await g2.signIn(a2, 'A')
    expect(read(g2)).toMatchObject({ surah: 18, ayah: 5 })
  })

  it('it is not left behind for the next account or guest: sign-out clears it, another account never inherits it', async () => {
    const accA = account(emptyPlaylist(), lastRead(18, 5, 900))
    const accB = account()
    const b = browser()
    await b.signIn(accA, 'A')
    b.signOut()
    expect(read(b)).toBeNull()
    await b.signIn(accA, 'A')
    expect(read(b)).toMatchObject({ surah: 18, ayah: 5 })
    b.syncs.forEach((s) => s.stop()) // session lost without a sign-out
    await b.signIn(accB, 'B')
    expect(read(b)).toBeNull()
    expect(accB.progress.lastRead).toBeNull()
  })
})
