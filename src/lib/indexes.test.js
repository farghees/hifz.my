import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { ayahCount, clampInt, sliceBlocks, describeRanges, parseAyahRef, rangesForJuz, rangesForPage, rangesForSurah, surahsInRanges, TOTAL_AYAHS } from './indexes.js'
import { formatCopy, normalizeSearch, splitWords, toArabicDigits } from './text.js'

const load = (f) => JSON.parse(readFileSync(new URL(`../../public/data/${f}`, import.meta.url), 'utf8'))
const chapters = load('chapters.json')
const juz = load('juz.json')
const pages = load('pages.json')

describe('data indexes (generated JSON)', () => {
  it('has 114 chapters whose ayah counts sum to 6236', () => {
    expect(chapters).toHaveLength(114)
    expect(chapters.reduce((s, c) => s + c.n, 0)).toBe(TOTAL_AYAHS)
  })
  it('juz index covers every ayah exactly once', () => {
    let sum = 0
    for (let j = 1; j <= 30; j++) sum += ayahCount(rangesForJuz(juz, j))
    expect(sum).toBe(TOTAL_AYAHS)
    expect(rangesForJuz(juz, 1)[0]).toEqual({ s: 1, f: 1, t: 7 })
    expect(surahsInRanges(rangesForJuz(juz, 30))[0]).toBe(78)
  })
  it('page index covers every ayah and ends at An-Nas', () => {
    let sum = 0
    for (let p = 1; p <= 604; p++) sum += ayahCount(rangesForPage(pages, p))
    expect(sum).toBe(TOTAL_AYAHS)
    expect(rangesForPage(pages, 604).at(-1)).toEqual({ s: 114, f: 1, t: 6 })
    expect(rangesForPage(pages, 999)).toEqual([])
  })
  it('describes ranges for labels', () => {
    expect(describeRanges(rangesForJuz(juz, 1), chapters)).toBe('Al-Fatihah 1–7, Al-Baqarah 1–141')
    expect(rangesForSurah(chapters, 2)).toEqual([{ s: 2, f: 1, t: 286 }])
  })
})

describe('parseAyahRef / clampInt', () => {
  it('accepts surah:ayah variants and rejects out-of-range input', () => {
    expect(parseAyahRef('2:255', chapters)).toEqual({ surah: 2, ayah: 255 })
    expect(parseAyahRef(' 36 12 ', chapters)).toEqual({ surah: 36, ayah: 12 })
    expect(parseAyahRef('112', chapters)).toEqual({ surah: 112, ayah: null })
    expect(parseAyahRef('2:287', chapters)).toBeNull()
    expect(parseAyahRef('115', chapters)).toBeNull()
    expect(parseAyahRef('abc', chapters)).toBeNull()
  })
  it('clampInt keeps values in range', () => {
    expect(clampInt('700', 1, 604)).toBe(604)
    expect(clampInt('-3', 1, 604)).toBe(1)
    expect(clampInt('x', 1, 604)).toBe(1)
  })
})

describe('sliceBlocks (progressive rendering)', () => {
  const blocks = [{ s: 1, f: 1, t: 3, verses: [{ n: 1 }, { n: 2 }, { n: 3 }] }, { s: 2, f: 1, t: 2, verses: [{ n: 1 }, { n: 2 }] }]
  it('truncates across block boundaries and drops empty blocks', () => {
    expect(sliceBlocks(blocks, 2)).toEqual([{ s: 1, f: 1, t: 3, verses: [{ n: 1 }, { n: 2 }] }])
    expect(sliceBlocks(blocks, 4).map((b) => b.verses.length)).toEqual([3, 1])
    expect(sliceBlocks(blocks, 99)).toEqual(blocks)
    expect(sliceBlocks(blocks, 0)).toEqual([])
  })
})

describe('text helpers', () => {
  it('folds stand-alone pause marks into the previous word (word count matches audio segments)', () => {
    expect(splitWords('ذَٰلِكَ ٱلْكِتَـٰبُ لَا رَيْبَ ۛ فِيهِ')).toHaveLength(5)
  })
  it('normalises search text', () => {
    expect(normalizeSearch("Al-Fātiḥah")).toBe(normalizeSearch('alfatihah'))
    expect(normalizeSearch("Ali 'Imran")).toBe('ali imran')
  })
  it('formats arabic digits and copy text', () => {
    expect(toArabicDigits(255)).toBe('٢٥٥')
    expect(formatCopy({ surahName: 'Al-Baqarah', ayah: { surah: 2, n: 255 }, arabic: 'x', ms: 'y', en: '' })).toBe('x\n\ny\n\n— Al-Baqarah 2:255')
  })
})
