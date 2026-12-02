import { describe, expect, it } from 'vitest'
import {
  MAX_PLAYLIST_ITEMS, addItems, clearItems, createPlaylistStore, emptyPlaylist, hasItem, hasSurah, mergePlaylists, moveItem, removeItem,
  sanitizePlaylist, setRepeat, setShuffle, toggleSurah,
} from './playlist.js'
import { rangeItem, surahItem } from './lib/playlistItems.js'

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
    expect(p).toEqual({ v: 2, updatedAt: 77, items: S(18, 36, 56, 67), repeat: true, shuffle: true, starterDismissed: true })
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
