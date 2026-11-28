// Static JSON loaders (pre-fetched at build time into public/data). Every loader is cached;
// a failed load is evicted so a retry actually re-requests.
const BASE = import.meta.env.BASE_URL
const cache = new Map()

function getJson(path) {
  if (!cache.has(path)) {
    const p = fetch(`${BASE}${path}`).then((r) => {
      if (!r.ok) throw new Error(`HTTP ${r.status} for ${path}`)
      return r.json()
    })
    p.catch(() => cache.delete(path))
    cache.set(path, p)
  }
  return cache.get(path)
}

export const loadChapters = () => getJson('data/chapters.json')
export const loadSurah = (id) => getJson(`data/surah/${id}.json`)
export const loadJuzIndex = () => getJson('data/juz.json')
export const loadPageIndex = () => getJson('data/pages.json')
/** Tajweed rule ranges of one surah ({ id, v: [[a, q], ...] }, see lib/tajweed.js). Fetched only while "Tajwid berwarna" is on. */
export const loadTajweed = (id) => getJson(`data/tajweed/${id}.json`)

/**
 * ranges: [{ s, f, t }] -> [{ s, f, t, verses: [...] }] (one block per range, verses sliced).
 * Surahs are fetched in parallel; each is cached, so Juz/Page views reuse them.
 */
export async function loadBlocks(ranges) {
  const ids = [...new Set(ranges.map((r) => r.s))]
  const surahs = new Map(await Promise.all(ids.map(async (id) => [id, await loadSurah(id)])))
  return ranges.map((r) => ({ ...r, verses: surahs.get(r.s).verses.slice(r.f - 1, r.t) }))
}
