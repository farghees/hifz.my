import { describe, expect, it } from 'vitest'
import { formatAyahRange, parseAyahParam, validateExcerpt } from './excerpt.js'

describe('validateExcerpt (1 <= from <= to <= count)', () => {
  it('accepts a valid range and trims/parses numbers', () => {
    expect(validateExcerpt('285', '286', 286)).toEqual({ ok: true, from: 285, to: 286 })
    expect(validateExcerpt(' 5 ', '5', 7)).toEqual({ ok: true, from: 5, to: 5 })
  })
  it('rejects empty, zero, non-numeric, reversed and out-of-range input with an error code (the dialog translates it)', () => {
    for (const [f, t] of [['', '3'], ['3', ''], ['0', '3'], ['a', '3'], ['5', '3'], ['1', '8'], ['8', '8'], ['1.5', '3'], ['-1', '3']]) {
      const r = validateExcerpt(f, t, 7)
      expect(r.ok).toBe(false)
      expect(['number', 'bounds', 'order']).toContain(r.error)
      expect(r.max).toBe(7)
    }
    expect(validateExcerpt('a', '3', 7).error).toBe('number')
    expect(validateExcerpt('1', '8', 7).error).toBe('bounds')
    expect(validateExcerpt('5', '3', 7).error).toBe('order')
  })
})

describe('deep-link parsing and labels', () => {
  it('parses a single ayah and a range, clamped to the surah', () => {
    expect(parseAyahParam('255', 286)).toEqual({ from: 255, to: 255 })
    expect(parseAyahParam('285-286', 286)).toEqual({ from: 285, to: 286 })
    expect(parseAyahParam('285-999', 286)).toEqual({ from: 285, to: 286 })
    expect(parseAyahParam('286-285', 286)).toEqual({ from: 286, to: 286 })
  })
  it('returns null for junk or an out-of-range start', () => {
    for (const bad of [undefined, '', 'x', '0', '287', '-5', '5-', '1-2-3']) expect(parseAyahParam(bad, 286)).toBeNull()
  })
  it('formats a range for display and links', () => {
    expect(formatAyahRange(285, 286)).toBe('285–286')
    expect(formatAyahRange(255, 255)).toBe('255')
  })
})
