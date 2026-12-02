import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { AYAH_COUNTS, MAX_AYAH } from './lib/ayahCounts.js'
import {
  MAX_BOOKMARKS, createProgressStore, emptyProgress, isBookmarked, listBookmarks, markAyahs, mergeProgress,
  sanitizeProgress, setBookmark, setLastRead, setMemorised, surahStats, toggleBookmark, totals,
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

describe('range bookmarks', () => {
  it('stores a range under surah:from-to, single ayat keep the old key', () => {
    let p = setBookmark(emptyProgress(), 2, 285, 286, true, 1)
    p = setBookmark(p, 2, 255, 255, true, 2)
    expect(Object.keys(p.bookmarks).sort()).toEqual(['2:255', '2:285-286'])
    expect(listBookmarks(p)).toEqual([
      { key: '2:255', surah: 2, ayah: 255, from: 255, to: 255, t: 2 },
      { key: '2:285-286', surah: 2, ayah: 285, from: 285, to: 286, t: 1 },
    ])
  })
  it('a range does not collide with its first ayah; toggling one leaves the other alone', () => {
    let p = setBookmark(setBookmark(emptyProgress(), 2, 285, 285, true, 1), 2, 285, 286, true, 2)
    expect(isBookmarked(p, 2, 285)).toBe(true)
    p = toggleBookmark(p, 2, 285, 3)
    expect(isBookmarked(p, 2, 285)).toBe(false)
    expect(listBookmarks(p).map((b) => b.key)).toEqual(['2:285-286'])
  })
  it('adding is idempotent for a live bookmark (identity) and revives a tombstone', () => {
    const p = setBookmark(emptyProgress(), 2, 285, 286, true, 1)
    expect(setBookmark(p, 2, 285, 286, true, 2)).toBe(p)
    const gone = setBookmark(p, 2, 285, 286, false, 3)
    expect(listBookmarks(gone)).toEqual([])
    expect(listBookmarks(setBookmark(gone, 2, 285, 286, true, 4))).toHaveLength(1)
  })
  it('sanitize keeps valid range keys and old single keys, drops bad ones', () => {
    const raw = { bookmarks: { '2:255': { t: 1 }, '2:285-286': { t: 2 }, '2:286-285': { t: 3 }, '2:5-5': { t: 3 }, '2:1-': { t: 3 }, 'x:1-2': { t: 3 }, '2:3-4': { t: 'a' } } }
    expect(Object.keys(sanitizeProgress(raw).bookmarks).sort()).toEqual(['2:255', '2:285-286'])
  })
  it('merge is per key, newest (or tombstone) wins, ranges and singles are independent', () => {
    const a = setBookmark(emptyProgress(), 2, 285, 286, true, 5)
    const b = setBookmark(setBookmark(emptyProgress(), 2, 285, 286, true, 3), 2, 285, 286, false, 9)
    const c = setBookmark(emptyProgress(), 2, 1, 1, true, 4)
    const m = mergeProgress(mergeProgress(a, b), c)
    expect(listBookmarks(m).map((x) => x.key)).toEqual(['2:1'])
    expect(mergeProgress(a, b)).toEqual(mergeProgress(b, a))
  })
})


describe('sanitizeProgress bounds', () => {
  const doc = (surahs = {}, bookmarks = {}, lastRead = null) => ({ v: 1, updatedAt: 1, lastRead, surahs, bookmarks })
  const s = (read) => ({ read, listened: [], memorised: [], memAt: 0 })
  it('ayah counts match public/data/chapters.json (and the longest surah is 286)', () => {
    const chapters = JSON.parse(readFileSync(new URL('../public/data/chapters.json', import.meta.url), 'utf8'))
    expect(chapters).toHaveLength(114)
    expect(AYAH_COUNTS.slice(1)).toEqual(chapters.map((c) => c.n))
    expect(Math.max(...AYAH_COUNTS)).toBe(MAX_AYAH)
  })
  it('keeps surah ids 1..114 only', () => {
    const out = sanitizeProgress(doc({ 0: s([[1, 1]]), 1: s([[1, 1]]), 114: s([[1, 1]]), 115: s([[1, 1]]), 99999: s([[1, 1]]) }))
    expect(Object.keys(out.surahs)).toEqual(['1', '114'])
  })
  it('clips ranges to the surah ayah count (per surah, not just 286) and drops what falls outside', () => {
    const out = sanitizeProgress(doc({ 1: s([[1, 50]]), 112: s([[5, 9]]), 2: s([[280, 5000], [0, 0], [-3, 2]]) }))
    expect(out.surahs['1'].read).toEqual([[1, 7]])
    expect(out.surahs['112'].read).toEqual([])
    expect(out.surahs['2'].read).toEqual([[1, 2], [280, 286]])
  })
  it('drops bookmarks and a last-read position that are out of range', () => {
    const t = { t: 1 }
    const out = sanitizeProgress(doc({}, { '2:255': t, '2:287': t, '1:8': t, '115:1': t, '0:1': t, '2:0': t, '2:285-286': t, '2:285-287': t, '112:3-9': t }, { surah: 1, ayah: 8, t: 1 }))
    expect(Object.keys(out.bookmarks).sort()).toEqual(['2:255', '2:285-286'])
    expect(out.lastRead).toBeNull()
    expect(sanitizeProgress(doc({}, {}, { surah: 114, ayah: 6, t: 1 })).lastRead).toMatchObject({ surah: 114, ayah: 6 })
  })
  it('caps bookmarks at MAX_BOOKMARKS keeping the newest, in sanitize and in merge', () => {
    const many = {}
    for (let n = 1; n <= 286; n++) for (let k = 0; k < 9; k++) if (n + k <= 286) many[`2:${n}${k ? '-' + (n + k) : ''}`] = { t: n * 10 + k }
    expect(Object.keys(many).length).toBeGreaterThan(MAX_BOOKMARKS)
    const out = sanitizeProgress(doc({}, many))
    expect(Object.keys(out.bookmarks)).toHaveLength(MAX_BOOKMARKS)
    const oldest = Math.min(...Object.values(out.bookmarks).map((b) => b.t))
    const dropped = Object.entries(many).filter(([k]) => !out.bookmarks[k])
    expect(dropped.every(([, b]) => b.t <= oldest)).toBe(true)
    const other = {}
    for (let n = 1; n <= 150; n++) other[`3:${n}`] = { t: 100000 + n }
    const merged = mergeProgress(out, doc({}, other))
    expect(Object.keys(merged.bookmarks)).toHaveLength(MAX_BOOKMARKS)
    expect(merged.bookmarks['3:150']).toEqual({ t: 100150 })
    expect(mergeProgress(doc({}, other), out)).toEqual(merged)
  })
})
