// Pure helpers over the pre-built data indexes (chapters.json, juz.json, pages.json).
// Range shape used throughout: { s: surah, f: from ayah, t: to ayah }.

export const TOTAL_AYAHS = 6236
export const TOTAL_PAGES = 604
export const TOTAL_JUZ = 30

export const clampInt = (v, min, max) => Math.min(max, Math.max(min, Math.floor(Number(v) || min)))

export const rangesForSurah = (chapters, id) => {
  const c = chapters.find((x) => x.id === id)
  return c ? [{ s: c.id, f: 1, t: c.n }] : []
}

export const rangesForJuz = (juzIndex, n) => juzIndex[String(n)] ?? []
export const rangesForPage = (pageIndex, n) => pageIndex[String(n)] ?? []

export const ayahCount = (ranges) => ranges.reduce((sum, r) => sum + (r.t - r.f + 1), 0)

/** "Al-Baqarah 1–141" style label for a list of ranges. */
export function describeRanges(ranges, chapters) {
  const name = (id) => chapters.find((c) => c.id === id)?.name ?? `Surah ${id}`
  return ranges
    .map((r) => (r.f === r.t ? `${name(r.s)} ${r.f}` : `${name(r.s)} ${r.f}–${r.t}`))
    .join(', ')
}

/** Parse "2:255", "2 255", "2/255", "255"-with-surah, or a bare surah number. */
export function parseAyahRef(input, chapters) {
  const m = String(input).trim().match(/^(\d{1,3})(?:\s*[:/.\s-]\s*(\d{1,3}))?$/)
  if (!m) return null
  const s = Number(m[1])
  const ch = chapters.find((c) => c.id === s)
  if (!ch) return null
  const ayah = m[2] ? Number(m[2]) : null
  if (ayah !== null && (ayah < 1 || ayah > ch.n)) return null
  return { surah: s, ayah }
}

/** Distinct surah ids touched by a list of ranges, in order. */
export const surahsInRanges = (ranges) => [...new Set(ranges.map((r) => r.s))]

/** The chapter after/before the given one (null at the ends). */
export const neighbourChapter = (chapters, id, delta) => chapters.find((c) => c.id === id + delta) ?? null

export const hasRevealedBismillahHeader = (ch) => ch.id !== 1 && ch.id !== 9

/** First `count` verses across blocks [{ s, f, t, verses }] (blocks that end up empty are dropped). */
export function sliceBlocks(blocks, count) {
  const out = []
  let left = count
  for (const b of blocks) {
    if (left <= 0) break
    out.push(b.verses.length <= left ? b : { ...b, verses: b.verses.slice(0, left) })
    left -= b.verses.length
  }
  return out
}
