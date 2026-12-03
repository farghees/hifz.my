import { describe, expect, it } from 'vitest'
import {
  MAX_PLAYLIST_ITEMS, addItems, clearItems, createPlaylistStore, dismissStarter, emptyPlaylist, hasItem, hasSurah, mergeGuestPlaylist, mergePlaylists, moveItem, removeItem,
  sanitizePlaylist, setRepeat, setShuffle, toggleSurah,
} from './playlist.js'
import { rangeItem, surahItem } from './lib/playlistItems.js'
import { STARTER } from './lib/playlistLogic.js'

const mem = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k) } }
const S = (...ids) => ids.map(surahItem)
const ids = (p) => p.items.map((i) => i.id)

describe('playlist document', () => {
  it('adds unique items in order and toggles whole surahs', () => {
    let p = addItems(emptyPlaylist(), S(67, 36, 67), 1)
    expect(ids(p)).toEqual(['s67', 's36'])
    expect(addItems(p, S(36), 2)).toBe(p) // no-op keeps identity
    p = toggleSurah(p, 18, 3)
    expect(ids(p)).toEqual(['s67', 's36', 's18'])
    p = toggleSurah(p, 36, 4)
    expect(ids(p)).toEqual(['s67', 's18'])
    expect(hasSurah(p, 67)).toBe(true)
    expect(hasItem(p, 's67')).toBe(true)
  })
  it('keeps range items next to whole surahs; the heart only touches the whole-surah item', () => {
    let p = addItems(emptyPlaylist(), [rangeItem(2, 285, 286), surahItem(2), rangeItem(2, 255, 255)], 1)
    expect(ids(p)).toEqual(['r2:285-286', 's2', 'r2:255-255'])
    expect(addItems(p, [rangeItem(2, 285, 286)], 2)).toBe(p) // same range twice = no-op
    p = toggleSurah(p, 2, 3)
    expect(ids(p)).toEqual(['r2:285-286', 'r2:255-255'])
    expect(hasSurah(p, 2)).toBe(false)
    p = toggleSurah(p, 2, 4)
    expect(ids(p)).toEqual(['r2:285-286', 'r2:255-255', 's2'])
  })
  it('reorders (clamped) and removes/clears items by id', () => {
    const p = addItems(emptyPlaylist(), [...S(1, 2), rangeItem(3, 1, 2), surahItem(4)], 1)
    expect(ids(moveItem(p, 0, 2, 2))).toEqual(['s2', 'r3:1-2', 's1', 's4'])
    expect(ids(moveItem(p, 3, -5, 2))).toEqual(['s4', 's1', 's2', 'r3:1-2'])
    expect(moveItem(p, 1, 1, 2)).toBe(p)
    expect(moveItem(p, 9, 0, 2)).toBe(p)
    expect(ids(removeItem(p, 'r3:1-2', 3))).toEqual(['s1', 's2', 's4'])
    expect(removeItem(p, 'nope', 3)).toBe(p)
    expect(clearItems(p, 4).items).toEqual([])
  })
  it('stores repeat / shuffle flags', () => {
    const p = setShuffle(setRepeat(emptyPlaylist(), true, 1), true, 2)
    expect(p).toMatchObject({ repeat: true, shuffle: true })
  })
  it('sanitizes junk (bad ids, duplicates, non-objects)', () => {
    expect(sanitizePlaylist('x')).toEqual(emptyPlaylist())
    expect(ids(sanitizePlaylist({ items: [1, 1, 200, 'a', 5, 0, { kind: 'range', surah: 2, from: 9, to: 3 }, null] }))).toEqual(['s1', 's5'])
    expect(sanitizePlaylist({ items: 'nope' }).items).toEqual([])
  })
  it('migrates a v1 document (plain surah ids) without losing order or flags', () => {
    const v1 = { v: 1, updatedAt: 77, items: [18, 36, 56, 67], repeat: true, shuffle: true, starterDismissed: true }
    const p = sanitizePlaylist(v1)
    expect(p).toEqual({ v: 2, updatedAt: 77, items: S(18, 36, 56, 67), repeat: true, shuffle: true, starterDismissed: true, clearedAt: 0 })
    expect(sanitizePlaylist(p)).toEqual(p) // idempotent
  })
  it('mixed legacy + new items in one document are all kept', () => {
    expect(ids(sanitizePlaylist({ items: [18, { kind: 'range', surah: 2, from: 285, to: 286 }, { kind: 'surah', surah: 36 }] }))).toEqual(['s18', 'r2:285-286', 's36'])
  })
  it('merge is last-writer-wins on the whole document, across versions', () => {
    const a = addItems(emptyPlaylist(), S(1, 2), 10)
    const b = addItems(emptyPlaylist(), [rangeItem(2, 285, 286)], 20)
    expect(ids(mergePlaylists(a, b))).toEqual(['r2:285-286'])
    expect(ids(mergePlaylists(b, a))).toEqual(['r2:285-286'])
    const legacyNewer = { v: 1, updatedAt: 30, items: [9] }
    expect(ids(mergePlaylists(b, legacyNewer))).toEqual(['s9'])
    expect(ids(mergePlaylists(legacyNewer, b))).toEqual(['s9'])
  })
  it('merge is commutative: equal timestamps resolve the same way on every device', () => {
    const a = addItems(emptyPlaylist(), S(1, 2), 10)
    const b = addItems(emptyPlaylist(), S(3), 10)
    expect(mergePlaylists(a, b)).toEqual(mergePlaylists(b, a))
    expect(mergePlaylists(a, a)).toEqual(a)
  })
  it('merge with an empty or junk side keeps the real playlist, and never mutates its inputs', () => {
    const a = addItems(emptyPlaylist(), S(18), 10)
    const frozen = JSON.stringify(a)
    expect(ids(mergePlaylists(a, null))).toEqual(['s18'])
    expect(ids(mergePlaylists(undefined, a))).toEqual(['s18'])
    expect(ids(mergePlaylists(a, emptyPlaylist()))).toEqual(['s18']) // a fresh device (updatedAt 0) adopts the account's list
    expect(ids(mergePlaylists(emptyPlaylist(), a))).toEqual(['s18'])
    expect(mergePlaylists(null, 'junk')).toEqual(emptyPlaylist())
    expect(JSON.stringify(a)).toBe(frozen)
  })
  it('a newer clear wins over an older list (deleting on one device sticks)', () => {
    const old = addItems(emptyPlaylist(), S(1, 2, 3), 10)
    expect(mergePlaylists(old, clearItems(old, 20)).items).toEqual([])
    expect(mergePlaylists(clearItems(old, 20), old).items).toEqual([])
  })
  describe('an empty list that was never deliberately emptied cannot wipe a non-empty one', () => {
    const account = addItems(emptyPlaylist(), S(18, 36), 100)
    const fresh = setRepeat(emptyPlaylist(), true, 500) // a new device: only a flag toggled, so it is "newer" but has no items
    it('keeps the other side items, in either argument order, while the winner flags still apply', () => {
      for (const m of [mergePlaylists(fresh, account), mergePlaylists(account, fresh)]) {
        expect(ids(m)).toEqual(['s18', 's36'])
        expect(m.repeat).toBe(true) // newer side's flag
        expect(m.updatedAt).toBe(500)
      }
      expect(mergePlaylists(fresh, account)).toEqual(mergePlaylists(account, fresh))
    })
    it('the starter card being dismissed on a fresh device does not wipe the account list either', () => {
      const dismissed = dismissStarter(emptyPlaylist(), 900)
      const m = mergePlaylists(account, dismissed)
      expect(ids(m)).toEqual(['s18', 's36'])
      expect(m.starterDismissed).toBe(true)
    })
    it('is stable: merging the result again changes nothing', () => {
      const m = mergePlaylists(fresh, account)
      expect(mergePlaylists(m, fresh)).toEqual(m)
      expect(mergePlaylists(account, m)).toEqual(m)
      expect(mergePlaylists(m, account)).toEqual(m)
    })
    it('a deliberate clear (Kosongkan, or removing the last item) still wins when it is newer, otherwise lists could never be emptied', () => {
      const cleared = clearItems(account, 300)
      expect(cleared.clearedAt).toBe(300)
      expect(mergePlaylists(account, cleared).items).toEqual([])
      expect(mergePlaylists(cleared, account).items).toEqual([])
      const last = removeItem(addItems(emptyPlaylist(), S(5), 100), 's5', 400)
      expect(last.clearedAt).toBe(400)
      expect(mergePlaylists(addItems(emptyPlaylist(), S(5), 100), last).items).toEqual([])
      expect(removeItem(account, 's18', 400).clearedAt).toBe(0) // not emptied: no clear marker
    })
    it('a clear does not erase items another device added after that clear, even if the clearing device edited a flag later', () => {
      const cleared = clearItems(account, 300)
      const addedElsewhere = addItems(emptyPlaylist(), S(67), 400)
      const clearedThenFlag = setShuffle(cleared, true, 500) // newest document, empty, but its clear predates the other device's items
      const m = mergePlaylists(clearedThenFlag, addedElsewhere)
      expect(ids(m)).toEqual(['s67'])
      expect(m.shuffle).toBe(true)
      expect(mergePlaylists(addedElsewhere, clearedThenFlag)).toEqual(m)
    })
    it('two empty lists stay empty; sanitize keeps clearedAt sane (a number, never after updatedAt)', () => {
      expect(mergePlaylists(fresh, emptyPlaylist()).items).toEqual([])
      expect(sanitizePlaylist({ updatedAt: 10, clearedAt: 99, items: [] }).clearedAt).toBe(10)
      expect(sanitizePlaylist({ updatedAt: 10, clearedAt: 'x' }).clearedAt).toBe(0)
      expect(sanitizePlaylist(sanitizePlaylist({ updatedAt: 10, clearedAt: 7 })).clearedAt).toBe(7)
    })
  })
  it(`sanitize caps the list at ${500} items (keeps the first, in order) so a document stays bounded`, () => {
    expect(MAX_PLAYLIST_ITEMS).toBe(500)
    const items = []
    for (let n = 1; n <= 114; n++) for (let from = 1; from <= 6; from++) items.push({ kind: 'range', surah: n, from, to: from + 1 }) // 684 unique
    const p = sanitizePlaylist({ updatedAt: 5, items })
    expect(p.items).toHaveLength(MAX_PLAYLIST_ITEMS)
    expect(p.items[0].id).toBe('r1:1-2')
    expect(sanitizePlaylist(p)).toEqual(p)
  })
  it('persists through the store and reloads; a stored v1 document loads as v2 items', () => {
    const storage = mem()
    const s = createPlaylistStore(storage)
    s.update((p) => addItems(p, [surahItem(18), rangeItem(2, 285, 286)], 5))
    s.flush()
    expect(ids(createPlaylistStore(storage).get())).toEqual(['s18', 'r2:285-286'])
    const old = mem()
    old.setItem('hifz.full.playlist.v1', JSON.stringify({ v: 1, updatedAt: 3, items: [113, 114], repeat: false, shuffle: false, starterDismissed: false }))
    expect(ids(createPlaylistStore(old).get())).toEqual(['s113', 's114'])
  })
})

describe('mergeGuestPlaylist (guest copy signing in to an account)', () => {
  const acct = (t, ...s) => addItems(emptyPlaylist(), S(...s), t)
  it('account items first in their order, then the guest items not there yet, de-duplicated by id', () => {
    const m = mergeGuestPlaylist(acct(900, 18, 36), addItems(emptyPlaylist(), [...S(36, 1), rangeItem(2, 1, 5), ...S(1)], 100), 1000)
    expect(ids(m)).toEqual(['s18', 's36', 's1', 'r2:1-5'])
  })
  it('ignores the guest\'s clearedAt and keeps the account\'s', () => {
    const guest = clearItems(addItems(emptyPlaylist(), S(1), 500), 600)
    const m = mergeGuestPlaylist({ ...acct(900, 5), clearedAt: 300 }, guest, 1000)
    expect(ids(m)).toEqual(['s5'])
    expect(m.clearedAt).toBe(300)
  })
  it('returns the account document untouched when the guest adds nothing', () => {
    const a = acct(900, 5, 6)
    expect(mergeGuestPlaylist(a, addItems(emptyPlaylist(), S(6), 50), 1000)).toEqual(a)
    expect(mergeGuestPlaylist(a, emptyPlaylist(), 1000)).toEqual(a)
  })
  it('the union is newer than both documents, so it also wins the server\'s newer-wins merge', () => {
    const account = acct(900, 5)
    const m = mergeGuestPlaylist(account, addItems(emptyPlaylist(), S(1), 2000), 1000)
    expect(m.updatedAt).toBeGreaterThan(900)
    expect(m.updatedAt).toBeGreaterThanOrEqual(2000)
    expect(ids(mergePlaylists(account, m))).toEqual(['s5', 's1'])
    expect(ids(mergePlaylists(m, account))).toEqual(['s5', 's1'])
    expect(mergeGuestPlaylist(account, addItems(emptyPlaylist(), S(1), 10), 100).updatedAt).toBe(901) // even with slow clocks
  })
  it('flags: the account\'s, unless it never saved a list; the guest never wipes them', () => {
    const accFlags = { ...acct(900, 5), repeat: true }
    expect(mergeGuestPlaylist(accFlags, { ...addItems(emptyPlaylist(), S(1), 950), repeat: false, shuffle: true }, 1000)).toMatchObject({ repeat: true, shuffle: false })
    expect(mergeGuestPlaylist(emptyPlaylist(), { ...addItems(emptyPlaylist(), S(1), 950), shuffle: true }, 1000)).toMatchObject({ shuffle: true })
  })
  it('does not mutate its inputs and respects the item cap', () => {
    const a = acct(900, 5)
    const g = addItems(emptyPlaylist(), S(1), 100)
    const before = JSON.stringify([a, g])
    mergeGuestPlaylist(a, g, 1000)
    expect(JSON.stringify([a, g])).toBe(before)
    const many = []
    for (let n = 1; n <= 114; n++) for (let from = 1; from <= 6; from++) many.push(rangeItem(n, from, from + 1))
    const big = addItems(emptyPlaylist(), many, 50)
    expect(mergeGuestPlaylist(acct(900, 5), big, 1000).items).toHaveLength(MAX_PLAYLIST_ITEMS)
  })
})

describe('the starter never leaks into an account through the guest merge', () => {
  const starterGuest = (t = 500) => addItems(emptyPlaylist(), [...STARTER], t)
  it('an untouched starter is ignored by an account that already has a list: nothing duplicated, nothing revived', () => {
    // the account removed Ad-Dukhan (44) and Ya-Sin (36) on purpose
    const account = addItems(emptyPlaylist(), [rangeItem(2, 285, 286), surahItem(32), surahItem(67)], 900)
    const m = mergeGuestPlaylist(account, starterGuest(5000), 1000)
    expect(m).toEqual(account)
    expect(ids(m)).toEqual(['r2:285-286', 's32', 's67'])
  })
  it('also for an account that deliberately emptied its list', () => {
    const account = { ...emptyPlaylist(), updatedAt: 900, clearedAt: 900 }
    expect(ids(mergeGuestPlaylist(account, starterGuest(), 1000))).toEqual([])
  })
  it('an account that never saved a list takes the accepted starter as its list', () => {
    expect(ids(mergeGuestPlaylist(emptyPlaylist(), starterGuest(), 1000))).toEqual(STARTER.map((i) => i.id))
  })
  it('once the guest changed the starter at all (added one surah) it is their own list and is unioned in full', () => {
    const account = addItems(emptyPlaylist(), S(5), 900)
    const guest = addItems(starterGuest(), S(1), 600)
    expect(ids(mergeGuestPlaylist(account, guest, 1000))).toEqual(['s5', ...STARTER.map((i) => i.id), 's1'])
  })
  it('an item both have is never doubled, whatever the order', () => {
    const account = addItems(emptyPlaylist(), [surahItem(67), rangeItem(18, 1, 10)], 900)
    const guest = addItems(starterGuest(), S(1), 600)
    const out = ids(mergeGuestPlaylist(account, guest, 1000))
    expect(new Set(out).size).toBe(out.length)
    expect(out.slice(0, 2)).toEqual(['s67', 'r18:1-10'])
  })
})
