import { describe, expect, it } from 'vitest'
import { itemCovers, itemShort, itemTitle, rangeDurationMs, rangeItem, rangeText, sanitizeItem, surahItem } from './playlistItems.js'
import { makeT } from '../i18n/translate.js'
import { normalizeTimings } from './timing.js'

const ms = makeT('ms')
const en = makeT('en')

describe('playlist items', () => {
  it('builds stable ids from the content', () => {
    expect(surahItem(18)).toEqual({ id: 's18', kind: 'surah', surah: 18 })
    expect(rangeItem(2, 285, 286)).toEqual({ id: 'r2:285-286', kind: 'range', surah: 2, from: 285, to: 286 })
    expect(rangeItem(2, 285, 286).id).toBe(rangeItem(2, 285, 286).id)
  })
  it('migrates legacy surah numbers and repairs objects (ids are recomputed, never trusted)', () => {
    expect(sanitizeItem(67)).toEqual(surahItem(67))
    expect(sanitizeItem({ kind: 'surah', surah: 5, id: 'evil' })).toEqual(surahItem(5))
    expect(sanitizeItem({ kind: 'range', surah: 2, from: 285, to: 286, id: 'x' })).toEqual(rangeItem(2, 285, 286))
  })
  it('rejects junk and invalid ranges', () => {
    for (const bad of [0, 115, 1.5, '7', null, undefined, {}, { kind: 'surah', surah: 0 },
      { kind: 'range', surah: 2, from: 0, to: 3 }, { kind: 'range', surah: 2, from: 5, to: 4 },
      { kind: 'range', surah: 2, from: 1, to: 287 }, { kind: 'range', surah: 2, from: 'a', to: 3 }, { kind: 'range', surah: 200, from: 1, to: 2 }]) {
      expect(sanitizeItem(bad)).toBeNull()
    }
  })
  it('labels: row text, short title (lock screen) and range text', () => {
    expect(rangeText(285, 286, ms)).toBe('ayat 285–286')
    expect(rangeText(255, 255, ms)).toBe('ayat 255')
    expect(rangeText(285, 286, en)).toBe('verses 285–286')
    expect(rangeText(255, 255, en)).toBe('verse 255')
    expect(itemTitle(surahItem(2), 'Al-Baqarah', ms)).toBe('Al-Baqarah')
    expect(itemTitle(rangeItem(2, 285, 286), 'Al-Baqarah', ms)).toBe('Al-Baqarah · ayat 285–286')
    expect(itemTitle(rangeItem(2, 285, 286), 'Al-Baqarah', en)).toBe('Al-Baqarah · verses 285–286')
    expect(itemShort(rangeItem(2, 285, 286), 'Al-Baqarah')).toBe('Al-Baqarah 285–286')
    expect(itemShort(rangeItem(2, 255, 255), 'Al-Baqarah')).toBe('Al-Baqarah 255')
    expect(itemShort(surahItem(2), 'Al-Baqarah')).toBe('Al-Baqarah')
  })
  it('covers an ayah', () => {
    expect(itemCovers(surahItem(2), 2, 100)).toBe(true)
    expect(itemCovers(surahItem(2), 3, 1)).toBe(false)
    expect(itemCovers(rangeItem(2, 285, 286), 2, 286)).toBe(true)
    expect(itemCovers(rangeItem(2, 285, 286), 2, 284)).toBe(false)
  })
  it('range duration comes from verse timings, null when unknown', () => {
    const t = normalizeTimings([1, 2, 3].map((n) => ({ verse_key: `9:${n}`, timestamp_from: n * 1000, timestamp_to: n * 1000 + 900, segments: [] })))
    expect(rangeDurationMs(t, 2, 3)).toBe(3900 - 2000)
    expect(rangeDurationMs(t, 3, 3)).toBe(900)
    expect(rangeDurationMs(t, 2, 9)).toBeNull()
    expect(rangeDurationMs([], 1, 1)).toBeNull()
  })
})
