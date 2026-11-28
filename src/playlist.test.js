import { describe, expect, it } from 'vitest'
import {
  addItems, clearItems, createPlaylistStore, emptyPlaylist, hasItem, mergePlaylists, moveItem, removeItem,
  sanitizePlaylist, setRepeat, setShuffle, toggleItem,
} from './playlist.js'

const mem = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k) } }

describe('playlist document', () => {
  it('adds unique items in order and toggles', () => {
    let p = addItems(emptyPlaylist(), [67, 36, 67], 1)
    expect(p.items).toEqual([67, 36])
    expect(addItems(p, [36], 2)).toBe(p) // no-op keeps identity
    p = toggleItem(p, 18, 3)
    expect(p.items).toEqual([67, 36, 18])
    p = toggleItem(p, 36, 4)
    expect(p.items).toEqual([67, 18])
    expect(hasItem(p, 67)).toBe(true)
  })
  it('reorders (clamped) and removes/clears', () => {
    let p = addItems(emptyPlaylist(), [1, 2, 3, 4], 1)
    expect(moveItem(p, 0, 2, 2).items).toEqual([2, 3, 1, 4])
    expect(moveItem(p, 3, -5, 2).items).toEqual([4, 1, 2, 3])
    expect(moveItem(p, 1, 1, 2)).toBe(p)
    expect(moveItem(p, 9, 0, 2)).toBe(p)
    expect(removeItem(p, 2, 3).items).toEqual([1, 3, 4])
    expect(clearItems(p, 4).items).toEqual([])
  })
  it('stores repeat / shuffle flags', () => {
    const p = setShuffle(setRepeat(emptyPlaylist(), true, 1), true, 2)
    expect(p).toMatchObject({ repeat: true, shuffle: true })
  })
  it('sanitizes junk (bad ids, duplicates, non-objects)', () => {
    expect(sanitizePlaylist('x')).toEqual(emptyPlaylist())
    expect(sanitizePlaylist({ items: [1, 1, 200, 'a', 5, 0] }).items).toEqual([1, 5])
  })
  it('merge is last-writer-wins on the whole document', () => {
    const a = addItems(emptyPlaylist(), [1, 2], 10)
    const b = addItems(emptyPlaylist(), [3], 20)
    expect(mergePlaylists(a, b).items).toEqual([3])
    expect(mergePlaylists(b, a).items).toEqual([3])
  })
  it('persists through the store and reloads', () => {
    const storage = mem()
    const s = createPlaylistStore(storage)
    s.update((p) => addItems(p, [18, 36], 5))
    s.flush()
    expect(createPlaylistStore(storage).get().items).toEqual([18, 36])
  })
})
