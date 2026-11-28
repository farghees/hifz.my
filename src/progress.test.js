import { describe, expect, it } from 'vitest'
import {
  createProgressStore, emptyProgress, isBookmarked, listBookmarks, markAyahs, mergeProgress,
  sanitizeProgress, setLastRead, setMemorised, surahStats, toggleBookmark, totals,
} from './progress.js'

const mem = () => {
  const m = new Map()
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k), m }
}

describe('progress mutations (immutable)', () => {
  it('marks ayahs read/listened and reports stats without mutating the input', () => {
    const p0 = emptyProgress()
    const p1 = markAyahs(p0, 'read', 2, 1, 5, 10)
    const p2 = markAyahs(p1, 'listened', 2, 3, 3, 11)
    expect(p0.surahs).toEqual({})
    expect(surahStats(p2, 2)).toEqual({ read: 5, listened: 1, memorised: 0 })
    expect(markAyahs(p2, 'read', 2, 2, 4, 12)).toBe(p2) // already read -> identity
  })
  it('sets and clears memorised ranges', () => {
    let p = setMemorised(emptyProgress(), 112, 1, 4, true, 5)
    p = setMemorised(p, 112, 2, 3, false, 6)
    expect(p.surahs['112'].memorised).toEqual([[1, 1], [4, 4]])
    expect(totals(p).memorised).toBe(2)
  })
  it('toggles bookmarks with tombstones and tracks last read', () => {
    let p = toggleBookmark(emptyProgress(), 2, 255, 1)
    expect(isBookmarked(p, 2, 255)).toBe(true)
    expect(listBookmarks(p)).toHaveLength(1)
    p = toggleBookmark(p, 2, 255, 2)
    expect(isBookmarked(p, 2, 255)).toBe(false)
    expect(p.bookmarks['2:255']).toEqual({ t: 2, del: true })
    expect(setLastRead(p, { surah: 18, ayah: 10, via: 'listen' }, 9).lastRead).toEqual({ surah: 18, ayah: 10, t: 9, via: 'listen' })
  })
})

describe('mergeProgress', () => {
  const a = markAyahs(setLastRead(emptyProgress(), { surah: 1, ayah: 1 }, 100), 'read', 2, 1, 10, 100)
  const b = markAyahs(setLastRead(emptyProgress(), { surah: 3, ayah: 7 }, 200), 'read', 2, 8, 20, 200)
  it('unions read ranges and keeps the newest last-read position', () => {
    const m = mergeProgress(a, b)
    expect(m.surahs['2'].read).toEqual([[1, 20]])
    expect(m.lastRead).toMatchObject({ surah: 3, ayah: 7 })
  })
  it('is commutative', () => {
    expect(mergeProgress(a, b)).toEqual(mergeProgress(b, a))
  })
  it('newer memorised state wins per surah (so un-marking syncs) and bookmark tombstones win when newer', () => {
    const x = setMemorised(emptyProgress(), 1, 1, 7, true, 10)
    const y = setMemorised(x, 1, 1, 7, false, 20)
    expect(mergeProgress(x, y).surahs['1'].memorised).toEqual([])
    const bm = toggleBookmark(emptyProgress(), 2, 1, 5)
    const del = toggleBookmark(bm, 2, 1, 9)
    expect(isBookmarked(mergeProgress(bm, del), 2, 1)).toBe(false)
  })
})

describe('sanitize + store', () => {
  it('survives garbage input', () => {
    expect(sanitizeProgress('nope')).toEqual(emptyProgress())
    expect(sanitizeProgress({ surahs: { x: {} }, bookmarks: { bad: { t: 1 } } })).toEqual(emptyProgress())
  })
  it('persists through a storage object and reloads', () => {
    const storage = mem()
    const s = createProgressStore(storage, { debounceMs: 1 })
    s.update((p) => markAyahs(p, 'read', 1, 1, 7, 1))
    s.flush()
    const s2 = createProgressStore(storage)
    expect(surahStats(s2.get(), 1).read).toBe(7)
  })
})
