import { describe, expect, it } from 'vitest'
import { popoverPos, TAJWEED_RULES, tajweedTapped } from './tajweed.js'

const box = (left, top, width = 20, height = 30) => ({ left, top, width, right: left + width, bottom: top + height, height })
/** A fake tap target: `closest('[data-tj]')` finds an element carrying rule code `tj` (or nothing). */
const span = (tj, rect = box(100, 200)) => ({ closest: (sel) => (sel === '[data-tj]' && tj !== undefined ? { dataset: { tj: String(tj) }, getBoundingClientRect: () => rect } : null) })

describe('tajweedTapped: which rule a tap landed on', () => {
  it('returns the rule code and the span box for a coloured span', () => {
    const rect = box(50, 80)
    expect(tajweedTapped(span(8, rect))).toEqual({ code: 8, rect })
    expect(TAJWEED_RULES[8].key).toBe('ikhafa')
  })
  it('accepts every rule code and nothing outside the table', () => {
    TAJWEED_RULES.forEach((_, i) => expect(tajweedTapped(span(i))?.code).toBe(i))
    expect(tajweedTapped(span(TAJWEED_RULES.length))).toBeNull()
    expect(tajweedTapped(span('x'))).toBeNull()
  })
  it('returns null for uncoloured text, a missing target or a non-element', () => {
    expect(tajweedTapped(span(undefined))).toBeNull()
    expect(tajweedTapped(null)).toBeNull()
    expect(tajweedTapped({})).toBeNull()
  })
})

describe('popoverPos: stays on a 375px phone screen', () => {
  const vp = { w: 375, h: 800, bottom: 0 }
  const scroll = { x: 0, y: 1000 }
  const pop = { w: 300, h: 80 }
  it('centres under the span and returns document coordinates', () => {
    const r = popoverPos(box(170, 300), pop, vp, scroll)
    expect(r).toEqual({ left: 180 - 150 + 0, top: 330 + 6 + 1000 })
  })
  it('is clamped inside both edges of the viewport', () => {
    expect(popoverPos(box(0, 300), pop, vp, scroll).left).toBe(8)
    expect(popoverPos(box(355, 300), pop, vp, scroll).left).toBe(375 - 300 - 8)
  })
  it('flips above the span when there is no room below (or the player bar is in the way)', () => {
    expect(popoverPos(box(170, 700), pop, vp, scroll).top).toBe(700 - 6 - 80 + 1000)
    expect(popoverPos(box(170, 600), pop, { ...vp, bottom: 120 }, scroll).top).toBe(600 - 6 - 80 + 1000)
  })
  it('stays below when it fits neither way (span at the very top of a short screen)', () => {
    expect(popoverPos(box(170, 10), pop, { w: 375, h: 100, bottom: 0 }, scroll).top).toBe(40 + 6 + 1000)
  })
})
