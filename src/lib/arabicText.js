// Which Arabic text + font the reader shows. Two stored fields (see scripts/fetch-data.mjs):
//   a = text_uthmani  -> Amiri Quran (and copy / excerpts: standard Unicode that pastes anywhere)
//   q = text_qpc_hafs -> KFGQPC UthmanicHafs (what quran.com renders in its "Uthmani QPC Hafs" style)
import { splitQpc } from './qpc.js'
import { toArabicDigits } from './text.js'

export const ARABIC_FONTS = ['uthmani', 'amiri']
export const DEFAULT_ARABIC_FONT = 'uthmani'
export const normalizeArabicFont = (f) => (ARABIC_FONTS.includes(f) ? f : DEFAULT_ARABIC_FONT)

/** Field to display: q only for the Uthmani font and only when the verse carries it. */
export const fieldFor = (font, v) => (normalizeArabicFont(font) === 'uthmani' && v?.q ? 'q' : 'a')

/** { text, field } of a verse: the words only (no ayah-end tail), plus the stored field they came from. */
export function verseArabic(v, font) {
  const field = fieldFor(font, v)
  return { field, text: field === 'q' ? splitQpc(v.q).body : v.a }
}

/**
 * The ayah-end number. UthmanicHafs draws Arabic-Indic digits as the ornate medallion by itself (a leading ۝ would
 * add a second, empty medallion); Amiri Quran needs the ۝ sign to enclose the digits.
 */
export const endMark = (n, field) => (field === 'q' ? '' : '۝') + toArabicDigits(n)

/** Bismillah / sample strings by font, from the generated sampleText.js. */
export const pickText = (pair, font) => (normalizeArabicFont(font) === 'uthmani' ? pair.q : pair.a)
