import { describe, expect, it } from 'vitest'
import { addRange, countInRanges, hasInRanges, mergeRanges, normalizeRanges, removeRange } from './ranges.js'

describe('ranges', () => {
  it('normalises, merges adjacent and overlapping ranges', () => {
    expect(normalizeRanges([[5, 7], [1, 3], [4, 4], [6, 10]])).toEqual([[1, 10]])
    expect(normalizeRanges([[3, 1]])).toEqual([[1, 3]])
  })
  it('adds and removes without mutating the input', () => {
    const base = [[1, 3]]
    expect(addRange(base, 5, 6)).toEqual([[1, 3], [5, 6]])
    expect(base).toEqual([[1, 3]])
    expect(removeRange([[1, 10]], 4, 6)).toEqual([[1, 3], [7, 10]])
    expect(removeRange([[1, 3], [5, 8]], 2, 6)).toEqual([[1, 1], [7, 8]])
  })
  it('counts and queries membership', () => {
    expect(countInRanges([[1, 3], [10, 10]])).toBe(4)
    expect(hasInRanges([[2, 4]], 4)).toBe(true)
    expect(hasInRanges([[2, 4]], 5)).toBe(false)
    expect(mergeRanges([[1, 2]], [[3, 4]])).toEqual([[1, 4]])
  })
})
