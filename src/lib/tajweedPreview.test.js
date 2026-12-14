import { describe, expect, it } from 'vitest'
import { encodeRanges, TAJWEED_KEYS } from './tajweed.js'
import { countRules, currentVerse, previewAyah } from './tajweedPreview.js'

const code = (k) => TAJWEED_KEYS.indexOf(k)

describe('countRules', () => {
  it('counts each rule and lists them in legend (group) order, not first-seen or code order', () => {
    // ghunnah (other, code 16) first in the text, then qalaqah (other, 7), madda_normal (mad, 3) twice, ham_wasl (silent, 0)
    const flat = encodeRanges([[0, 1, code('ghunnah')], [2, 3, code('qalaqah')], [4, 5, code('madda_normal')], [6, 7, code('madda_normal')], [8, 9, code('ham_wasl')]])
    expect(countRules(flat)).toEqual([
      { code: 0, key: 'ham_wasl', count: 1 },
      { code: 3, key: 'madda_normal', count: 2 },
      { code: 7, key: 'qalaqah', count: 1 },
      { code: 16, key: 'ghunnah', count: 1 },
    ])
  })
  it('is empty for a verse with no coloured rule (or no data)', () => {
    expect(countRules([])).toEqual([])
    expect(countRules()).toEqual([])
  })
})

describe('previewAyah', () => {
  it('shows verse 1 during the Bismillah pre-roll', () => {
    expect(previewAyah({ intro: 'bismillah', ayah: 0 })).toBe(1)
  })
  it('shows the playing verse for the whole time it plays (start, middle, end)', () => {
    for (const tMs of [10000, 15000, 19999]) expect(previewAyah({ ayah: 4, tMs, fromMs: 10000, toMs: 20000 })).toBe(4)
  })
  it("does nothing without a playing ayah (Ta'awwudh intro, nothing loaded)", () => {
    expect(previewAyah({ ayah: 0 })).toBe(null)
    expect(previewAyah({ intro: 'taawwudh', ayah: 0 })).toBe(null)
    expect(previewAyah({})).toBe(null)
  })
})

describe('currentVerse', () => {
  const ones = [[0, 1, 0]]
  const rows = new Map([[1, [ones, ones, ones]]])
  it('finds a verse in the loaded surah', () => expect(currentVerse(rows, 1, 2)).toEqual({ s: 1, n: 2, flat: ones }))
  it('is null for a verse past the end or a surah that is not loaded', () => {
    expect(currentVerse(rows, 1, 4)).toBe(null)
    expect(currentVerse(rows, 5, 1)).toBe(null)
  })
})
