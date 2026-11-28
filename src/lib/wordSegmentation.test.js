import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import counts from './__fixtures__/quran-word-counts.json'
import { splitWords } from './text.js'

// counts: { [surah]: number[] } - per-verse word counts from the quran.com word-by-word API
// (regenerate with `npm run gen-word-segmentation`). Verse text comes from the shipped data files.
const verses = []
for (let s = 1; s <= 114; s++) {
  const file = JSON.parse(readFileSync(new URL(`../../public/data/surah/${s}.json`, import.meta.url), 'utf8'))
  for (const v of file.verses) verses.push({ key: `${s}:${v.n}`, s, n: v.n, a: v.a })
}

describe('word segmentation equals quran.com', () => {
  it('covers every verse of the Quran', () => {
    expect(verses).toHaveLength(6236)
    expect(Object.values(counts).flat()).toHaveLength(6236)
  })

  it('has quran.com\'s word count for every verse', () => {
    const wrong = verses.filter((v) => splitWords(v.a).length !== counts[v.s][v.n - 1]).map((v) => v.key)
    expect(wrong).toEqual([])
  })

  it('re-joins to the stored verse text exactly (displayed text is unchanged)', () => {
    const wrong = verses.filter((v) => splitWords(v.a).join(' ') !== v.a).map((v) => v.key)
    expect(wrong).toEqual([])
  })

  it('never yields an empty or letterless word', () => {
    const wrong = verses.filter((v) => splitWords(v.a).some((w) => !/\p{L}/u.test(w))).map((v) => v.key)
    expect(wrong).toEqual([])
  })
})

describe('splitWords cases', () => {
  it('attaches the leading hizb sign to the first word (2:26 is 39 words, not 40)', () => {
    const a = verses.find((v) => v.key === '2:26').a
    expect(a.startsWith('۞')).toBe(true)
    const words = splitWords(a)
    expect(words).toHaveLength(39)
    expect(words[0].startsWith('۞ ')).toBe(true)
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
  })
})
