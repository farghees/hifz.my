import { describe, expect, it } from 'vitest'
import { buildOrder, decideAfterEnded, formatDuration, positionIn, shuffleOrder, stepOrder, STARTER, totalDuration } from './playlistLogic.js'

// deterministic rng (mulberry32)
const seeded = (a) => () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }

describe('order + shuffle', () => {
  const items = [18, 36, 56, 67, 78]
  it('keeps list order when shuffle is off', () => {
    expect(buildOrder(items, { shuffle: false })).toEqual(items)
    expect(buildOrder(items)).not.toBe(items) // a copy
  })
  it('shuffle is a permutation, deterministic for a seed, and starts at the current surah', () => {
    const a = buildOrder(items, { shuffle: true, current: 56, rng: seeded(7) })
    const b = buildOrder(items, { shuffle: true, current: 56, rng: seeded(7) })
    expect(a).toEqual(b)
    expect(a[0]).toBe(56)
    expect([...a].sort((x, y) => x - y)).toEqual([...items].sort((x, y) => x - y))
  })
  it('shuffle ignores a current that is not in the list', () => {
    expect(shuffleOrder(items, seeded(1), 99)).toHaveLength(5)
  })
  it('starter set is 18, 36, 56, 67', () => { expect(STARTER).toEqual([18, 36, 56, 67]) })
})

describe('stepOrder (next / prev at the edges)', () => {
  const order = [18, 36, 56]
  it('moves forward and back inside the list', () => {
    expect(stepOrder(order, 18, 1)).toBe(36)
    expect(stepOrder(order, 56, -1)).toBe(36)
  })
  it('stops at the ends without repeat', () => {
    expect(stepOrder(order, 56, 1, false)).toBeNull()
    expect(stepOrder(order, 18, -1, false)).toBeNull()
  })
  it('wraps at the ends with repeat', () => {
    expect(stepOrder(order, 56, 1, true)).toBe(18)
    expect(stepOrder(order, 18, -1, true)).toBe(56)
  })
  it('a single-item list repeats itself only with repeat on', () => {
    expect(stepOrder([67], 67, 1, true)).toBe(67)
    expect(stepOrder([67], 67, 1, false)).toBeNull()
  })
  it('handles an empty list and a current that was removed', () => {
    expect(stepOrder([], 1, 1, true)).toBeNull()
    expect(stepOrder(order, 99, 1)).toBe(18)
    expect(stepOrder(order, 99, -1)).toBe(56)
  })
})

describe('decideAfterEnded (ended -> advance)', () => {
  const order = [113, 114]
  it('playlist mode continues to the next item', () => {
    expect(decideAfterEnded({ playlistMode: true, order, current: 113, repeat: false, autoAdvance: false })).toEqual({ type: 'chapter', id: 114 })
  })
  it('playlist mode stops at the end, or wraps with repeat', () => {
    expect(decideAfterEnded({ playlistMode: true, order, current: 114, repeat: false, autoAdvance: true })).toEqual({ type: 'stop' })
    expect(decideAfterEnded({ playlistMode: true, order, current: 114, repeat: true, autoAdvance: false })).toEqual({ type: 'chapter', id: 113 })
  })
  it('outside playlist mode the auto-advance setting decides (and 114 is the last chapter)', () => {
    expect(decideAfterEnded({ playlistMode: false, order, current: 5, repeat: false, autoAdvance: true })).toEqual({ type: 'chapter', id: 6 })
    expect(decideAfterEnded({ playlistMode: false, order, current: 5, repeat: false, autoAdvance: false })).toEqual({ type: 'stop' })
    expect(decideAfterEnded({ playlistMode: false, order, current: 114, repeat: false, autoAdvance: true })).toEqual({ type: 'stop' })
  })
})

describe('position + duration helpers', () => {
  it('reports position in the order', () => {
    expect(positionIn([18, 36, 67], 36)).toEqual({ pos: 2, total: 3 })
    expect(positionIn([18], 5)).toBeNull()
  })
  it('totals durations only when all are known', () => {
    expect(totalDuration([1, 2], { 1: 60000, 2: 120000 })).toBe(180000)
    expect(totalDuration([1, 2], { 1: 60000 })).toBeNull()
    expect(formatDuration(3_900_000)).toBe('1j 05m')
    expect(formatDuration(540_000)).toBe('9m')
  })
})
