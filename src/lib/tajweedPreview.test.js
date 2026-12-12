import { describe, expect, it } from 'vitest'
import { encodeRanges, TAJWEED_KEYS } from './tajweed.js'
import { countRules, nextVerse, previewAyah } from './tajweedPreview.js'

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

describe('previewAyah (verse 4 plays from 10 000 to 20 000 ms)', () => {
  const at = (tMs, o = {}) => previewAyah({ ayah: 4, tMs, fromMs: 10000, toMs: 20000, ...o })
  it('previews the next verse during the last 3 s', () => {
    expect(at(16999)).toBe(null)
    expect(at(17000)).toBe(5)
    expect(at(19999)).toBe(5)
  })
  it('keeps the card for the verse that just started until 3 s into it', () => {
    expect(at(10000)).toBe(4)
    expect(at(12999)).toBe(4)
    expect(at(13000)).toBe(null)
  })
  it('shows verse 1 during the Bismillah pre-roll, and for 3 s after it when no pre-roll played', () => {
    expect(previewAyah({ intro: 'bismillah', ayah: 0, tMs: 0, fromMs: 0, toMs: 0 })).toBe(1)
    expect(previewAyah({ ayah: 1, tMs: 500, fromMs: 1000, toMs: 9000 })).toBe(1) // before verse 1's own window opens
    expect(previewAyah({ ayah: 1, tMs: 3999, fromMs: 1000, toMs: 9000 })).toBe(1)
    expect(previewAyah({ ayah: 1, tMs: 4000, fromMs: 1000, toMs: 9000 })).toBe(null)
  })
  it('prefers the upcoming verse on a verse shorter than the two windows together', () => {
    expect(previewAyah({ ayah: 2, tMs: 500, fromMs: 0, toMs: 4000 })).toBe(2)
    expect(previewAyah({ ayah: 2, tMs: 1500, fromMs: 0, toMs: 4000 })).toBe(3)
  })
  it('does nothing without a playing ayah (Ta\'awwudh intro, nothing loaded)', () => {
    expect(at(16000, { ayah: 0 })).toBe(null)
    expect(previewAyah({ intro: 'taawwudh', ayah: 0, tMs: 0, fromMs: 0, toMs: 0 })).toBe(null)
  })
})

describe('nextVerse', () => {
  const ones = [[0, 1, 0]]
  const rows = new Map([[1, [ones, ones, ones]], [2, [ones]]])
  it('finds a verse in the loaded surah', () => expect(nextVerse(rows, 1, 2)).toEqual({ s: 1, n: 2, flat: ones }))
  it('rolls over to verse 1 of the next surah only when that surah is loaded', () => {
    expect(nextVerse(rows, 1, 4)).toEqual({ s: 2, n: 1, flat: ones })
    expect(nextVerse(new Map([[1, rows.get(1)]]), 1, 4)).toBe(null)
  })
  it('skips a surah whose data is not loaded', () => expect(nextVerse(rows, 5, 1)).toBe(null))
})
