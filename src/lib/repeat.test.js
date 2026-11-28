import { describe, expect, it } from 'vitest'
import { DEFAULT_REPEAT, nextOnEnd, normalizeRepeat } from './repeat.js'

const ayahs = [1, 2, 3, 4, 5] // timings index i <-> ayah i+1
const R = (o) => ({ ...DEFAULT_REPEAT, ...o })

describe('mode off', () => {
  it('advances, and ends after the last ayah', () => {
    expect(nextOnEnd({ index: 0, plays: 0 }, R({ mode: 'off' }), ayahs)).toEqual({ action: 'next', index: 1, plays: 0 })
    expect(nextOnEnd({ index: 4, plays: 0 }, R({ mode: 'off' }), ayahs).action).toBe('end')
  })
})

describe('mode ayah (each ayah N times)', () => {
  const rep = R({ mode: 'ayah', count: 3 })
  it('replays until N plays are done, then moves on', () => {
    expect(nextOnEnd({ index: 1, plays: 0 }, rep, ayahs)).toEqual({ action: 'replay', index: 1, plays: 1 })
    expect(nextOnEnd({ index: 1, plays: 1 }, rep, ayahs)).toEqual({ action: 'replay', index: 1, plays: 2 })
    expect(nextOnEnd({ index: 1, plays: 2 }, rep, ayahs)).toEqual({ action: 'next', index: 2, plays: 0 })
  })
  it('count 1 behaves like off', () => {
    expect(nextOnEnd({ index: 1, plays: 0 }, R({ mode: 'ayah', count: 1 }), ayahs).action).toBe('next')
  })
  it('infinity never leaves the ayah', () => {
    expect(nextOnEnd({ index: 1, plays: 9999 }, R({ mode: 'ayah', count: Infinity }), ayahs).action).toBe('replay')
  })
  it('ends on the last ayah once its repeats are exhausted', () => {
    expect(nextOnEnd({ index: 4, plays: 2 }, rep, ayahs).action).toBe('end')
  })
})

describe('mode range (loop ayah A..B)', () => {
  const rep = R({ mode: 'range', from: 2, to: 4, loops: 2 })
  it('plays through inside the range, keeping the loop counter', () => {
    expect(nextOnEnd({ index: 1, plays: 1 }, rep, ayahs)).toEqual({ action: 'next', index: 2, plays: 1 })
  })
  it('jumps back to the range start at its end until loops are done', () => {
    expect(nextOnEnd({ index: 3, plays: 0 }, rep, ayahs)).toEqual({ action: 'goto', index: 1, plays: 1 })
    expect(nextOnEnd({ index: 3, plays: 1 }, rep, ayahs)).toEqual({ action: 'next', index: 4, plays: 0 })
  })
  it('does not loop ayahs outside the range', () => {
    expect(nextOnEnd({ index: 0, plays: 0 }, rep, ayahs).action).toBe('next')
    expect(nextOnEnd({ index: 4, plays: 0 }, rep, ayahs).action).toBe('end')
  })
  it('infinite loops never exit; a one-ayah range repeats that ayah', () => {
    expect(nextOnEnd({ index: 3, plays: 50 }, R({ mode: 'range', from: 2, to: 4, loops: Infinity }), ayahs).action).toBe('goto')
    expect(nextOnEnd({ index: 2, plays: 0 }, R({ mode: 'range', from: 3, to: 3 }), ayahs)).toEqual({ action: 'goto', index: 2, plays: 1 })
  })
})

describe('normalizeRepeat', () => {
  it('swaps reversed ranges, clamps to the chapter and repairs junk', () => {
    expect(normalizeRepeat({ mode: 'range', from: 9, to: 3 }, 7)).toMatchObject({ from: 3, to: 7 })
    expect(normalizeRepeat({ mode: 'bogus', count: -4 })).toMatchObject({ mode: 'off', count: 1 })
    expect(normalizeRepeat({ mode: 'ayah', count: Infinity }).count).toBe(Infinity)
  })
})

describe('persistence helpers', () => {
  it('round-trips Infinity through JSON and scopes range loops to their chapter', async () => {
    const { serializeRepeat, effectiveRepeat } = await import('./repeat.js')
    const r = R({ mode: 'ayah', count: Infinity, chapter: 2 })
    const back = normalizeRepeat(JSON.parse(JSON.stringify(serializeRepeat(r))))
    expect(back.count).toBe(Infinity)
    expect(back.loops).toBe(Infinity)
    expect(effectiveRepeat(R({ mode: 'range', chapter: 2 }), 3).mode).toBe('off')
    expect(effectiveRepeat(R({ mode: 'range', chapter: 2 }), 2).mode).toBe('range')
  })
})
