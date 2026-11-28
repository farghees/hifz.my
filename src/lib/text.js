import { foldMarks } from './wordFold.js'
import { FUSED_WORDS_QPC, JOINED_WORDS, JOINED_WORDS_QPC } from './joinedWords.js'

const AR_DIGITS = '٠١٢٣٤٥٦٧٨٩'
export const toArabicDigits = (n) => String(n).replace(/\d/g, (d) => AR_DIGITS[d])

// joined (spaced) pairs per stored field: a = text_uthmani, q = text_qpc_hafs body (see qpc.js)
const JOINED = { a: new Set(JOINED_WORDS), q: new Set(JOINED_WORDS_QPC) }

/**
 * Split a verse into words the way quran.com counts them (signs folded in, spaced pairs joined).
 * field: 'a' for text_uthmani (default), 'q' for the text_qpc_hafs BODY (pass splitQpc(q).body, never the ayah-end digits).
 * Returns { words, glue }: glue[i] is true when word i is written with NO space after word i-1. That happens only in
 * text_qpc_hafs, where the verse text fuses a few quran.com word pairs into one token (15:7 "لَّوۡمَا" = لَّوۡ + مَا).
 * Re-joining words with ' ' (or '' where glued) reproduces the input exactly.
 */
export function splitWordsEx(arabic = '', field = 'a') {
  const joined = JOINED[field] ?? JOINED.a
  const out = []
  for (const word of foldMarks(arabic)) {
    const prev = out[out.length - 1]
    if (prev !== undefined && joined.has(`${prev} ${word}`)) out[out.length - 1] = `${prev} ${word}`
    else out.push(word)
  }
  if (field !== 'q') return { words: out, glue: out.map(() => false) }
  const words = []
  const glue = []
  for (const w of out) {
    const parts = FUSED_WORDS_QPC[w] ?? [w]
    parts.forEach((p, i) => { words.push(p); glue.push(i > 0) })
  }
  return { words, glue }
}

export const splitWords = (arabic = '', field = 'a') => splitWordsEx(arabic, field).words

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
