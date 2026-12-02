// Local-first progress tracking. One module, one JSON document, structured so that a future
// Google-login sync only needs:  const merged = mergeProgress(local, remote); store.replace(merged)
//
// Document shape (PROGRESS_VERSION 1):
// {
//   v: 1, updatedAt: ms,
//   lastRead: { surah, ayah, t, via: 'read' | 'listen' } | null,
//   surahs: { "2": { read: [[1,5]], listened: [[1,3]], memorised: [[1,2]], memAt: ms } },
//   bookmarks: { "2:255": { t: ms, del?: true }, "2:285-286": { t: ms } }
//     key = "surah:ayah" (single ayah) or "surah:from-to" (an excerpt, from < to); del = tombstone so deletes sync
// }
// Ranges are inclusive [from, to] ayah numbers, kept normalised (see lib/ranges.js).
import { addRange, countInRanges, hasInRanges, mergeRanges, normalizeRanges, removeRange } from './lib/ranges.js'
import { AYAH_COUNTS, SURAH_COUNT } from './lib/ayahCounts.js'
import { readJson, safeStorage, writeJson } from './lib/storage.js'

export const PROGRESS_VERSION = 1
export const PROGRESS_KEY = 'hifz.full.progress.v1'

export const MAX_BOOKMARKS = 2000 // per document; the newest (by t) win, tombstones included

export const emptyProgress = () => ({ v: PROGRESS_VERSION, updatedAt: 0, lastRead: null, surahs: {}, bookmarks: {} })

const validSurah = (id) => Number.isInteger(id) && id >= 1 && id <= SURAH_COUNT
/** Keep only the part of each range that lies inside the surah (1..its ayah count); the rest is dropped. */
const clipRanges = (ranges, surah) => normalizeRanges(normalizeRanges(ranges).flatMap(([a, b]) => {
  const from = Math.max(a, 1)
  const to = Math.min(b, AYAH_COUNTS[surah])
  return from <= to ? [[from, to]] : []
}))
const validAyah = (surah, ayah) => validSurah(surah) && Number.isInteger(ayah) && ayah >= 1 && ayah <= AYAH_COUNTS[surah]
const newestBookmarks = (bookmarks) => {
  const entries = Object.entries(bookmarks)
  if (entries.length <= MAX_BOOKMARKS) return bookmarks
  return Object.fromEntries(entries.sort((x, y) => y[1].t - x[1].t || (x[0] < y[0] ? -1 : 1)).slice(0, MAX_BOOKMARKS))
}

/** Repair anything coming from storage or a server so the rest of the app can trust the shape.
 *  Out-of-range surahs / ayat / bookmarks are dropped and bookmarks are capped at MAX_BOOKMARKS. */
export function sanitizeProgress(raw) {
  const out = emptyProgress()
  if (!raw || typeof raw !== 'object') return out
  out.updatedAt = Number(raw.updatedAt) || 0
  const lr = raw.lastRead
  if (lr && validAyah(lr.surah, lr.ayah)) {
    out.lastRead = { surah: lr.surah, ayah: lr.ayah, t: Number(lr.t) || 0, via: lr.via === 'listen' ? 'listen' : 'read' }
  }
  for (const [id, s] of Object.entries(raw.surahs ?? {})) {
    if (!/^\d+$/.test(id) || !validSurah(Number(id)) || !s) continue
    out.surahs[id] = {
      read: clipRanges(s.read, Number(id)),
      listened: clipRanges(s.listened, Number(id)),
      memorised: clipRanges(s.memorised, Number(id)),
      memAt: Number(s.memAt) || 0,
    }
  }
  for (const [key, b] of Object.entries(raw.bookmarks ?? {})) {
    if (validBookmarkKey(key) && b && Number.isFinite(b.t)) out.bookmarks[key] = b.del ? { t: b.t, del: true } : { t: b.t }
  }
  out.bookmarks = newestBookmarks(out.bookmarks)
  return out
}

const validBookmarkKey = (key) => {
  const m = /^(\d+):(\d+)(?:-(\d+))?$/.exec(key)
  if (!m) return false
  const [surah, from] = [Number(m[1]), Number(m[2])]
  const to = m[3] === undefined ? from : Number(m[3])
  return validAyah(surah, from) && validAyah(surah, to) && to >= from && (m[3] === undefined || to > from)
}
const bookmarkKey = (surah, from, to = from) => (to > from ? `${surah}:${from}-${to}` : `${surah}:${from}`)

export const loadProgress = (storage = safeStorage()) => sanitizeProgress(readJson(PROGRESS_KEY, null, storage))
export const saveProgress = (p, storage = safeStorage()) => writeJson(PROGRESS_KEY, p, storage)

const surahOf = (p, id) => p.surahs[id] ?? { read: [], listened: [], memorised: [], memAt: 0 }
const withSurah = (p, id, patch, now) => ({
  ...p,
  updatedAt: now,
  surahs: { ...p.surahs, [id]: { ...surahOf(p, id), ...patch } },
})

export function setLastRead(p, { surah, ayah, via = 'read' }, now = Date.now()) {
  return { ...p, updatedAt: now, lastRead: { surah, ayah, t: now, via } }
}

/** kind: 'read' | 'listened' */
export function markAyahs(p, kind, surah, from, to = from, now = Date.now()) {
  const cur = surahOf(p, surah)
  if (hasRange(cur[kind], from, to)) return p // no-op keeps identity (no needless re-render/persist)
  return withSurah(p, surah, { [kind]: addRange(cur[kind], from, to) }, now)
}
const hasRange = (ranges, from, to) => {
  for (let n = from; n <= to; n++) if (!hasInRanges(ranges, n)) return false
  return true
}

export function setMemorised(p, surah, from, to, value, now = Date.now()) {
  const cur = surahOf(p, surah)
  const memorised = value ? addRange(cur.memorised, from, to) : removeRange(cur.memorised, from, to)
  return withSurah(p, surah, { memorised, memAt: now }, now)
}

/** Set (on) or clear (off) a bookmark for ayah `from` or the excerpt from..to. No-op (identity) when already so. */
export function setBookmark(p, surah, from, to = from, on = true, now = Date.now()) {
  const key = bookmarkKey(surah, from, to)
  const b = p.bookmarks[key]
  if (Boolean(b && !b.del) === on) return p
  return { ...p, updatedAt: now, bookmarks: { ...p.bookmarks, [key]: on ? { t: now } : { t: now, del: true } } }
}

export const toggleBookmark = (p, surah, ayah, now = Date.now()) => setBookmark(p, surah, ayah, ayah, !isBookmarked(p, surah, ayah), now)

/** Is this exact single ayah bookmarked? (excerpt bookmarks are separate entries) */
export const isBookmarked = (p, surah, ayah) => {
  const b = p.bookmarks[`${surah}:${ayah}`]
  return Boolean(b && !b.del)
}

export function listBookmarks(p) {
  return Object.entries(p.bookmarks)
    .filter(([, b]) => !b.del)
    .map(([key, b]) => {
      const [surah, ayahs] = key.split(':')
      const [from, to = from] = ayahs.split('-').map(Number)
      return { key, surah: Number(surah), ayah: from, from, to, t: b.t }
    })
    .sort((a, b) => b.t - a.t)
}

export const surahStats = (p, id) => {
  const s = surahOf(p, id)
  return { read: countInRanges(s.read), listened: countInRanges(s.listened), memorised: countInRanges(s.memorised) }
}

export function totals(p) {
  const t = { read: 0, listened: 0, memorised: 0 }
  for (const id of Object.keys(p.surahs)) {
    const s = surahStats(p, id)
    t.read += s.read
    t.listened += s.listened
    t.memorised += s.memorised
  }
  return t
}

/**
 * Deterministic, commutative merge of two progress documents (local + server):
 *  - read / listened: union
 *  - memorised: per surah, the side with the newer memAt wins (so un-marking can sync)
 *  - lastRead: newer wins;  bookmarks: per key, newer entry (or tombstone) wins
 */
export function mergeProgress(a, b) {
  const A = sanitizeProgress(a)
  const B = sanitizeProgress(b)
  const out = emptyProgress()
  out.updatedAt = Math.max(A.updatedAt, B.updatedAt)
  out.lastRead = (A.lastRead?.t ?? -1) >= (B.lastRead?.t ?? -1) ? A.lastRead ?? B.lastRead : B.lastRead
  for (const id of new Set([...Object.keys(A.surahs), ...Object.keys(B.surahs)])) {
    const x = surahOf(A, id)
    const y = surahOf(B, id)
    const newer = x.memAt >= y.memAt ? x : y
    out.surahs[id] = {
      read: mergeRanges(x.read, y.read),
      listened: mergeRanges(x.listened, y.listened),
      memorised: newer.memorised,
      memAt: Math.max(x.memAt, y.memAt),
    }
  }
  for (const key of new Set([...Object.keys(A.bookmarks), ...Object.keys(B.bookmarks)])) {
    const x = A.bookmarks[key]
    const y = B.bookmarks[key]
    out.bookmarks[key] = !x ? y : !y ? x : x.t >= y.t ? x : y
  }
  out.bookmarks = newestBookmarks(out.bookmarks)
  return out
}

/** Tiny observable store (works with React's useSyncExternalStore). Writes are debounced. */
export function createProgressStore(storage = safeStorage(), { debounceMs = 600 } = {}) {
  let state = loadProgress(storage)
  const listeners = new Set()
  let timer = null
  const flush = () => {
    if (timer) clearTimeout(timer)
    timer = null
    saveProgress(state, storage)
  }
  const set = (next) => {
    if (next === state) return
    state = next
    listeners.forEach((l) => l())
    if (timer) clearTimeout(timer)
    timer = setTimeout(flush, debounceMs)
  }
  return {
    get: () => state,
    update: (fn) => set(fn(state)),
    replace: (p) => set(sanitizeProgress(p)),
    subscribe: (l) => { listeners.add(l); return () => listeners.delete(l) },
    flush,
  }
}
