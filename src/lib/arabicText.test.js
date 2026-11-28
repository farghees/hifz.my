import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { ARABIC_FONTS, endMark, fieldFor, normalizeArabicFont, pickText, verseArabic } from './arabicText.js'
import { splitQpc } from './qpc.js'
import { BISMILLAH, SAMPLE } from './sampleText.js'

const fatiha = JSON.parse(readFileSync(new URL('../../public/data/surah/1.json', import.meta.url), 'utf8')).verses
const mulk1 = JSON.parse(readFileSync(new URL('../../public/data/surah/67.json', import.meta.url), 'utf8')).verses[0]

describe('arabic font choice', () => {
  it('defaults to uthmani and rejects unknown values', () => {
    expect(ARABIC_FONTS).toEqual(['uthmani', 'amiri'])
    expect(normalizeArabicFont(undefined)).toBe('uthmani')
    expect(normalizeArabicFont('comic')).toBe('uthmani')
    expect(normalizeArabicFont('amiri')).toBe('amiri')
  })
  it('shows q (words only) in uthmani and a in amiri', () => {
    expect(verseArabic(mulk1, 'uthmani')).toEqual({ field: 'q', text: splitQpc(mulk1.q).body })
    expect(verseArabic(mulk1, 'amiri')).toEqual({ field: 'a', text: mulk1.a })
    expect(verseArabic(mulk1, 'uthmani').text.includes(' ')).toBe(false)
  })
  it('falls back to a when a verse has no q', () => {
    expect(fieldFor('uthmani', { a: 'x' })).toBe('a')
  })
  it('end mark: digits only for the Hafs font (it draws the medallion), the ۝ sign for Amiri', () => {
    expect(endMark(286, 'q')).toBe('٢٨٦')
    expect(endMark(1, 'a')).toBe('۝١')
  })
})

describe('Bismillah and settings sample come from the data (never typed by hand)', () => {
  it('BISMILLAH is 1:1 and SAMPLE is 1:2 in both fields', () => {
    expect(BISMILLAH).toEqual({ a: fatiha[0].a, q: splitQpc(fatiha[0].q).body })
    expect(SAMPLE).toEqual({ a: fatiha[1].a, q: splitQpc(fatiha[1].q).body })
    expect(pickText(BISMILLAH, 'uthmani')).toBe(BISMILLAH.q)
    expect(pickText(BISMILLAH, 'amiri')).toBe(BISMILLAH.a)
  })
})
