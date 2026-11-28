import { foldMarks } from './wordFold.js'
import { JOINED_WORDS } from './joinedWords.js'

const AR_DIGITS = '٠١٢٣٤٥٦٧٨٩'
export const toArabicDigits = (n) => String(n).replace(/\d/g, (d) => AR_DIGITS[d])

const JOINED = new Set(JOINED_WORDS)

/** Split an Uthmani verse into words the way quran.com counts them (signs folded in, spaced pairs joined). */
export function splitWords(arabic = '') {
  const out = []
  for (const word of foldMarks(arabic)) {
    const prev = out[out.length - 1]
    if (prev !== undefined && JOINED.has(`${prev} ${word}`)) out[out.length - 1] = `${prev} ${word}`
    else out.push(word)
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
