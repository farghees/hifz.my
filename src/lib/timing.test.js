import { describe, expect, it } from 'vitest'
import { findAyahIndex, findWordIndex, indexOfAyah, isAtAyahEnd, normalizeTimings } from './timing.js'

const raw = [
  { verse_key: '2:2', timestamp_from: 5000, timestamp_to: 9000, duration: -4000, segments: [[1, 5000, 6000], [2, 6000, 9500]] },
  { verse_key: '2:1', timestamp_from: 1000, timestamp_to: 5000, duration: -4000, segments: [[1, 1000, 5000]] },
  { verse_key: '2:3', timestamp_from: 9000, timestamp_to: 9000, segments: [] }, // zero length -> dropped
  { verse_key: '2:4', timestamp_from: 9000, timestamp_to: 12000, segments: [] },
]
const timings = normalizeTimings(raw)

describe('normalizeTimings', () => {
  it('sorts by start time, drops empty windows, parses ayah numbers', () => {
    expect(timings.map((t) => t.ayah)).toEqual([1, 2, 4])
  })
  it('clamps segments that overrun the verse end', () => {
    expect(timings[1].segments[1]).toEqual([2, 6000, 9000])
  })
})

describe('findAyahIndex', () => {
  it('returns -1 inside the intro window before the first ayah', () => {
    expect(findAyahIndex(timings, 0)).toBe(-1)
    expect(findAyahIndex(timings, 999)).toBe(-1)
  })
  it('finds the ayah containing t (start inclusive, end exclusive)', () => {
    expect(findAyahIndex(timings, 1000)).toBe(0)
    expect(findAyahIndex(timings, 4999)).toBe(0)
    expect(findAyahIndex(timings, 5000)).toBe(1)
    expect(findAyahIndex(timings, 11999)).toBe(2)
  })
  it('keeps the last ayah after the end and handles empty input', () => {
    expect(findAyahIndex(timings, 99999)).toBe(2)
    expect(findAyahIndex([], 10)).toBe(-1)
  })
})

describe('findWordIndex / helpers', () => {
  const segs = timings[1].segments
  it('tracks the current word and holds the previous one during gaps', () => {
    expect(findWordIndex(segs, 5000)).toBe(1)
    expect(findWordIndex(segs, 6500)).toBe(2)
    expect(findWordIndex(segs, 4000)).toBe(0)
  })
  it('indexOfAyah maps ayah number to timings index', () => {
    expect(indexOfAyah(timings, 4)).toBe(2)
    expect(indexOfAyah(timings, 3)).toBe(-1)
  })
  it('isAtAyahEnd uses the guard window', () => {
    expect(isAtAyahEnd(timings[0], 4930, 60)).toBe(false)
    expect(isAtAyahEnd(timings[0], 4950, 60)).toBe(true)
  })
})
