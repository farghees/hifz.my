import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import counts from './__fixtures__/quran-word-counts.json'

import { JOINED_WORDS_QPC } from './joinedWords.js'
import { splitQpc } from './qpc.js'
import { splitWordsEx, splitWords, toArabicDigits } from './text.js'

// counts: { [surah]: number[] } - per-verse word counts from the quran.com word-by-word API
// (regenerate with `npm run gen-word-segmentation`). Verse text comes from the shipped data files.
// Two stored fields are displayed: a = text_uthmani (Amiri Quran), q = text_qpc_hafs body (KFGQPC UthmanicHafs).
const verses = []
for (let s = 1; s <= 114; s++) {
  const file = JSON.parse(readFileSync(new URL(`../../public/data/surah/${s}.json`, import.meta.url), 'utf8'))
  for (const v of file.verses) verses.push({ key: `${s}:${v.n}`, s, n: v.n, a: v.a, q: v.q, body: splitQpc(v.q).body })
}
const textOf = { a: (v) => v.a, q: (v) => v.body }
const rejoin = ({ words, glue }) => words.reduce((acc, w, i) => (i === 0 ? w : acc + (glue[i] ? '' : ' ') + w), '')

describe('covers every verse of the Quran', () => {
  it('has 6236 verses and 6236 quran.com counts', () => {
    expect(verses).toHaveLength(6236)
    expect(Object.values(counts).flat()).toHaveLength(6236)
  })
})

describe.each(['a', 'q'])('word segmentation of field %s equals quran.com', (f) => {
  it('has quran.com\'s word count for every verse (6236/6236)', () => {
    const wrong = verses.filter((v) => splitWords(textOf[f](v), f).length !== counts[v.s][v.n - 1]).map((v) => v.key)
    expect(wrong).toEqual([])
  })

  it('re-joins to the stored verse text exactly (displayed text is unchanged)', () => {
    const wrong = verses.filter((v) => rejoin(splitWordsEx(textOf[f](v), f)) !== textOf[f](v)).map((v) => v.key)
    expect(wrong).toEqual([])
  })

  it('never yields an empty or letterless word', () => {
    const wrong = verses.filter((v) => splitWords(textOf[f](v), f).some((w) => !/\p{L}/u.test(w))).map((v) => v.key)
    expect(wrong).toEqual([])
  })
})

describe('text_qpc_hafs (q) ayah-end tail', () => {
  it('is a separator + the Arabic-Indic verse number on every verse, and splitQpc removes exactly that', () => {
    const wrong = verses.filter((v) => !(v.q === v.body + v.q.charAt(v.body.length) + toArabicDigits(v.n) && /^[\u00a0 ]$/.test(v.q.charAt(v.body.length)))).map((v) => v.key)
    expect(wrong).toEqual([])
    expect(splitQpc(verses.find((v) => v.key === '2:72').q).num).toBe('٧٢') // the API has a plain space here, not NBSP
  })
  it('keeps the number out of the words (no word ends in a digit)', () => {
    expect(verses.filter((v) => splitWords(v.body, 'q').some((w) => /[\u0660-\u0669]/.test(w))).map((v) => v.key)).toEqual([])
  })
  it('splitQpc leaves text without a tail alone', () => {
    expect(splitQpc('بِسۡمِ')).toEqual({ body: 'بِسۡمِ', num: '' })
  })
})

describe('splitWords cases', () => {
  it('attaches the leading hizb sign to the first word (2:26 is 39 words, not 40) in both fields', () => {
    for (const f of ['a', 'q']) {
      const v = verses.find((x) => x.key === '2:26')
      const text = textOf[f](v)
      expect(text.startsWith('۞')).toBe(true)
      const words = splitWords(text, f)
      expect(words).toHaveLength(39)
      expect(words[0].startsWith('۞')).toBe(true)
      expect(words[0].length).toBeGreaterThan(2)
    }
  })
  it('keeps the NBSP text_qpc_hafs puts after the hizb sign (re-joins byte for byte)', () => {
    const body = verses.find((x) => x.key === '2:26').body
    expect(body.startsWith('۞\u00a0')).toBe(true)
    expect(splitWords(body, 'q')[0].startsWith('۞\u00a0')).toBe(true)
  })
  it('attaches the sajdah sign to the preceding word', () => {
    const words = splitWords('فَٱسْجُدُوا۟ لِلَّهِ ۩')
    expect(words).toHaveLength(2)
    expect(words[1].endsWith(' ۩')).toBe(true)
  })
  it('counts the spaced pairs quran.com treats as one word', () => {
    expect(splitWords('إِنَّ بَعْدَ مَا جَآءَكَ')).toHaveLength(3)
    expect(splitWords('سَلَـٰمٌ عَلَىٰٓ إِلْ يَاسِينَ')).toHaveLength(3)
    expect(splitWords('مِن بَعْدِ مَا')).toHaveLength(3) // a different pair is left alone
    const first = verses[0].body.split(' ')[0] // text from the data files, never typed by hand
    for (const pair of JOINED_WORDS_QPC) expect(splitWords(`${pair} ${first}`, 'q')).toHaveLength(2)
  })
  it('splits the three tokens text_qpc_hafs fuses (15:7, 27:20, 36:22) into quran.com\'s words with no space between', () => {
    const { words, glue } = splitWordsEx(verses.find((x) => x.key === '15:7').body, 'q')
    expect(words).toHaveLength(8)
    expect(words[0] + words[1]).toBe(verses.find((x) => x.key === '15:7').body.split(' ')[0])
    expect(glue.slice(0, 3)).toEqual([false, true, false])
    for (const k of ['27:20', '36:22']) {
      const r = splitWordsEx(verses.find((x) => x.key === k).body, 'q')
      expect(r.glue.filter(Boolean)).toHaveLength(1)
    }
  })
})
