const AR_DIGITS = '٠١٢٣٤٥٦٧٨٩'
export const toArabicDigits = (n) => String(n).replace(/\d/g, (d) => AR_DIGITS[d])

// Standalone Quranic annotation marks (waqf signs etc.) that the text API puts between spaces
// but the word-level audio segments do not count as words.
const MARK_ONLY = /^[ؕ-ؚۖ-ۜ۞-۪ۤۧۨ-ۭ‌-‏]+$/

/** Split an Uthmani verse into words, folding stand-alone pause marks into the preceding word. */
export function splitWords(arabic = '') {
  const out = []
  for (const token of arabic.split(/\s+/).filter(Boolean)) {
    if (MARK_ONLY.test(token) && out.length) out[out.length - 1] += ` ${token}`
    else out.push(token)
  }
  return out
}

/** Lower-case, strip diacritics / apostrophes / hyphens so "Al-Fatihah" matches "alfatihah". */
export function normalizeSearch(s = '') {
  return s
    .normalize('NFD')
    .replace(/[̀-ًͯ-ٰٟ]/g, '')
    .replace(/[‘’ʻʼ'`´-]/g, '')
    .replace(/\s+/g, ' ')
    .toLowerCase()
    .trim()
}

export function formatCopy({ surahName, ayah, arabic, ms, en }) {
  const parts = [arabic]
  if (ms) parts.push(ms)
  if (en) parts.push(en)
  parts.push(`— ${surahName} ${ayah.surah}:${ayah.n}`)
  return parts.join('\n\n')
}

export const fmtTime = (sec) => {
  if (!Number.isFinite(sec) || sec < 0) return '--:--'
  const s = Math.floor(sec)
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const r = String(s % 60).padStart(2, '0')
  return h ? `${h}:${String(m).padStart(2, '0')}:${r}` : `${m}:${r}`
}
