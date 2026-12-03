import { describe, expect, it } from 'vitest'
import { rangeItem, surahItem } from './playlistItems.js'
import { makeT } from '../i18n/translate.js'
import { buildOrder, decideAfterEnded, formatDuration, isUntouchedStarter, itemContaining, positionIn, shuffleOrder, starterOffered, stepOrder, STARTER, totalDuration } from './playlistLogic.js'
import { sanitizePlaylist } from '../playlist.js'

// deterministic rng (mulberry32)
const seeded = (a) => () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
const S = (...ids) => ids.map(surahItem)
const idsOf = (a) => a.map((i) => i.id)

describe('order + shuffle', () => {
  const items = [...S(18, 36), rangeItem(2, 285, 286), ...S(67, 78)]
  it('keeps list order when shuffle is off', () => {
    expect(buildOrder(items, { shuffle: false })).toEqual(items)
    expect(buildOrder(items)).not.toBe(items) // a copy
  })
  it('shuffle is a permutation, deterministic for a seed, and starts at the current item', () => {
    const a = buildOrder(items, { shuffle: true, current: 'r2:285-286', rng: seeded(7) })
    const b = buildOrder(items, { shuffle: true, current: 'r2:285-286', rng: seeded(7) })
    expect(a).toEqual(b)
    expect(a[0].id).toBe('r2:285-286')
    expect(idsOf(a).sort()).toEqual(idsOf(items).sort())
  })
  it('shuffle ignores a current that is not in the list', () => {
    expect(shuffleOrder(items, seeded(1), 'nope')).toHaveLength(5)
  })
})

describe('starter playlist (the owner\'s list, hardcoded)', () => {
  it('is exactly this ordered list: 2:285-286, 32, 67, 18:1-10, 18:101-110, 36, 56, 44', () => {
    expect(STARTER.map((i) => i.id)).toEqual(['r2:285-286', 's32', 's67', 'r18:1-10', 'r18:101-110', 's36', 's56', 's44'])
    expect(STARTER.filter((i) => i.kind === 'surah')).toHaveLength(5)
    expect(STARTER.filter((i) => i.kind === 'range')).toHaveLength(3) // "5 surahs · 3 excerpts"
  })
  it('is a clean document: every item survives sanitize unchanged, no duplicates, and it is frozen (nothing can edit it by accident)', () => {
    const p = sanitizePlaylist({ updatedAt: 1, items: STARTER })
    expect(p.items).toEqual(STARTER)
    expect(new Set(STARTER.map((i) => i.id)).size).toBe(STARTER.length)
    expect(Object.isFrozen(STARTER) && STARTER.every(Object.isFrozen)).toBe(true)
  })
  it('isUntouchedStarter: only the whole list in the same order', () => {
    expect(isUntouchedStarter([...STARTER])).toBe(true)
    expect(isUntouchedStarter(STARTER.slice(0, 7))).toBe(false)
    expect(isUntouchedStarter([...STARTER].reverse())).toBe(false)
    expect(isUntouchedStarter([...STARTER, { id: 's1', kind: 'surah', surah: 1 }])).toBe(false)
    expect(isUntouchedStarter([])).toBe(false)
  })
  it('starterOffered: empty and not dismissed; a signed-in visitor only after the first sync finished', () => {
    const empty = { items: [], starterDismissed: false }
    expect(starterOffered(empty)).toBe(true)
    expect(starterOffered({ ...empty, starterDismissed: true })).toBe(false)
    expect(starterOffered({ ...empty, items: [...STARTER] })).toBe(false)
    for (const syncStatus of ['idle', 'syncing', 'error']) expect(starterOffered(empty, { signedIn: true, syncStatus })).toBe(false)
    expect(starterOffered(empty, { signedIn: true, syncStatus: 'synced' })).toBe(true)
    expect(starterOffered(empty, { signedIn: false, syncStatus: 'syncing' })).toBe(true)
  })
})

describe('stepOrder (next / prev at the edges, by item id)', () => {
  const order = [surahItem(18), rangeItem(2, 285, 286), surahItem(56)]
  it('moves forward and back inside the list', () => {
    expect(stepOrder(order, 's18', 1).id).toBe('r2:285-286')
    expect(stepOrder(order, 's56', -1).id).toBe('r2:285-286')
  })
  it('stops at the ends without repeat', () => {
    expect(stepOrder(order, 's56', 1, false)).toBeNull()
    expect(stepOrder(order, 's18', -1, false)).toBeNull()
  })
  it('wraps at the ends with repeat', () => {
    expect(stepOrder(order, 's56', 1, true).id).toBe('s18')
    expect(stepOrder(order, 's18', -1, true).id).toBe('s56')
  })
  it('a single-item list repeats itself only with repeat on', () => {
    expect(stepOrder(S(67), 's67', 1, true).id).toBe('s67')
    expect(stepOrder(S(67), 's67', 1, false)).toBeNull()
  })
  it('handles an empty list and a current that was removed', () => {
    expect(stepOrder([], 's1', 1, true)).toBeNull()
    expect(stepOrder(order, 'gone', 1).id).toBe('s18')
    expect(stepOrder(order, 'gone', -1).id).toBe('s56')
  })
  it('two items of the same surah are distinguished', () => {
    const o = [rangeItem(2, 1, 5), rangeItem(2, 285, 286)]
    expect(stepOrder(o, 'r2:1-5', 1).id).toBe('r2:285-286')
    expect(stepOrder(o, 'r2:285-286', -1).id).toBe('r2:1-5')
  })
})

describe('decideAfterEnded (item finished -> advance)', () => {
  const order = S(113, 114)
  it('playlist mode continues to the next item', () => {
    expect(decideAfterEnded({ playlistMode: true, order, currentId: 's113', repeat: false, autoAdvance: false })).toEqual({ type: 'item', item: surahItem(114) })
  })
  it('playlist mode stops at the end, or wraps with repeat', () => {
    expect(decideAfterEnded({ playlistMode: true, order, currentId: 's114', repeat: false, autoAdvance: true })).toEqual({ type: 'stop' })
    expect(decideAfterEnded({ playlistMode: true, order, currentId: 's114', repeat: true, autoAdvance: false })).toEqual({ type: 'item', item: surahItem(113) })
  })
  it('a range item hands over to the next item (also a range in the same surah)', () => {
    const o = [rangeItem(2, 285, 286), rangeItem(2, 1, 5)]
    expect(decideAfterEnded({ playlistMode: true, order: o, currentId: 'r2:285-286', repeat: false, autoAdvance: false }).item.id).toBe('r2:1-5')
  })
  it('outside playlist mode the auto-advance setting decides (and 114 is the last chapter)', () => {
    expect(decideAfterEnded({ playlistMode: false, order, current: 5, repeat: false, autoAdvance: true })).toEqual({ type: 'chapter', id: 6 })
    expect(decideAfterEnded({ playlistMode: false, order, current: 5, repeat: false, autoAdvance: false })).toEqual({ type: 'stop' })
    expect(decideAfterEnded({ playlistMode: false, order, current: 114, repeat: false, autoAdvance: true })).toEqual({ type: 'stop' })
  })
})

describe('position + duration helpers', () => {
  it('reports position in the order', () => {
    expect(positionIn(S(18, 36, 67), 's36')).toEqual({ pos: 2, total: 3 })
    expect(positionIn(S(18), 'x')).toBeNull()
  })
  it('totals durations (keyed by item id) only when all are known', () => {
    const items = [surahItem(1), rangeItem(2, 285, 286)]
    expect(totalDuration(items, { s1: 60000, 'r2:285-286': 120000 })).toBe(180000)
    expect(totalDuration(items, { s1: 60000 })).toBeNull()
    expect(formatDuration(3_900_000, makeT('ms'))).toBe('1j 05m')
    expect(formatDuration(3_900_000, makeT('en'))).toBe('1h 05m')
    expect(formatDuration(540_000, makeT('ms'))).toBe('9m')
  })
})

describe('itemContaining (which playlist item a tapped ayah belongs to)', () => {
  const order = [rangeItem(2, 285, 286), surahItem(36)]
  it('prefers the current item when it covers the ayah', () => {
    expect(itemContaining([surahItem(2), rangeItem(2, 285, 286)], 2, 285, 'r2:285-286').id).toBe('r2:285-286')
  })
  it('falls back to the first covering item, or null', () => {
    expect(itemContaining(order, 36, 5, 'r2:285-286').id).toBe('s36')
    expect(itemContaining(order, 2, 100, 'r2:285-286')).toBeNull()
  })
})
