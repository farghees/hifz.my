// Word-by-word audio (tap a word to hear it): quran.com's wbw clips, one short mp3 per word,
// https://audio.qurancdn.com/wbw/SSS_AAA_WWW.mp3 (3-digit zero-padded surah, ayah and word number).
//
// WWW is NOT simply the word's index in the verse. quran.com numbers the items of the Uthmani text, and every waqf / sajdah /
// hizb sign that Uthmani writes as its own token takes a number of its own (2:7 reads word 6, [sign], word 7, so the 7th word
// is wbw/002_007_008.mp3). 2,705 of the 6,236 verses have such a gap, so counting words would play the wrong clip from the
// first sign onwards. wordAudioPositions() reproduces the numbering from the stored text_uthmani; `npm run verify-word-audio`
// compares it with the audio_url of every word of quran.com's API (77,429 words) and fails on any difference.
import { splitWordsEx } from './text.js'

export const WBW_BASE = 'https://audio.qurancdn.com'

const HAS_LETTER = /\p{L}/u
const pad3 = (n) => String(n).padStart(3, '0')

// Verses whose upstream numbering breaks the rule: 2:181 puts the number of the waqf sign after إِنَّ instead of before it.
// value: the number of every word, in order.
const POSITION_EXCEPTIONS = {
  '2:181': [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 12, 13, 14],
}

/**
 * The wbw number of every word of a verse, in word order (the same order as splitWordsEx(a, 'a').words, which also is the order of
 * the words of text_qpc_hafs: both fields have quran.com's word count in every verse).
 * a: the verse's text_uthmani. key: "surah:ayah". A run of sign tokens takes ONE number (36:52 has two in a row), before the
 * word it precedes (the hizb sign of 2:26) or after the word it follows (a waqf sign).
 */
export function wordAudioPositions(a, key = '') {
  const fixed = POSITION_EXCEPTIONS[key]
  const { words } = splitWordsEx(a, 'a')
  if (fixed) {
    if (fixed.length !== words.length) throw new Error(`position exception ${key} no longer fits the verse`)
    return [...fixed]
  }
  let signs = 0
  return words.map((w, i) => {
    const tokens = w.split(/\s+/).filter(Boolean)
    const lead = !HAS_LETTER.test(tokens[0])
    const trail = !HAS_LETTER.test(tokens[tokens.length - 1])
    if (lead) signs++
    const position = i + 1 + signs
    if (trail) signs++
    return position
  })
}

/** Path of a word's clip below WBW_BASE, exactly as quran.com's `audio_url` field gives it ("wbw/001_001_001.mp3"). */
export function wordAudioPath(surah, ayah, position) {
  for (const [name, v] of [['surah', surah], ['ayah', ayah], ['position', position]]) {
    if (!Number.isInteger(v) || v < 1 || v > 999) throw new RangeError(`wordAudioPath: ${name} must be an integer 1..999, got ${v}`)
  }
  return `wbw/${pad3(surah)}_${pad3(ayah)}_${pad3(position)}.mp3`
}

/** Full URL of a clip; position is the wbw number from wordAudioPositions (NOT the word index). */
export const wordAudioUrl = (surah, ayah, position) => `${WBW_BASE}/${wordAudioPath(surah, ayah, position)}`
