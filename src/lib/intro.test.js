import { describe, expect, it } from 'vitest'
import probe from './__fixtures__/bismillah-probe.json'
import { TAAWWUDH_FALLBACK, TAAWWUDH_OWN, planIntro, taawwudhClip } from './intro.js'

const on = { bismillahOn: true, taawwudhOn: true }

describe('planIntro: which clip plays before the chapter audio', () => {
  it('whole surah / range from ayah 1: the Bismillah only', () => {
    expect(planIntro({ ...on, chapter: 67, ayah: 1 })).toBe('bismillah')
    expect(planIntro({ ...on, chapter: 67, ayah: 1, excerpt: true })).toBe('bismillah')
  })
  it('range starting after ayah 1: the Ta\'awwudh only, never the Bismillah', () => {
    expect(planIntro({ ...on, chapter: 2, ayah: 285, excerpt: true })).toBe('taawwudh')
    expect(planIntro({ bismillahOn: true, taawwudhOn: false, chapter: 2, ayah: 285, excerpt: true })).toBeNull()
    expect(planIntro({ bismillahOn: false, taawwudhOn: true, chapter: 2, ayah: 285, excerpt: true })).toBe('taawwudh')
  })
  it('a mid-surah jump that is not a playlist excerpt start plays nothing', () => {
    expect(planIntro({ ...on, chapter: 67, ayah: 5 })).toBeNull()
  })
  it('surah 1 and 9 from ayah 1 get no Bismillah; an excerpt of 9 after ayah 1 still gets the Ta\'awwudh', () => {
    expect(planIntro({ ...on, chapter: 1, ayah: 1 })).toBeNull()
    expect(planIntro({ ...on, chapter: 9, ayah: 1 })).toBeNull()
    expect(planIntro({ ...on, chapter: 9, ayah: 128, excerpt: true })).toBe('taawwudh')
  })
  it('starting paused, or an internal restart (repeat ayah, qari switch: bismillah:false), plays nothing', () => {
    expect(planIntro({ ...on, chapter: 67, ayah: 1, play: false })).toBeNull()
    expect(planIntro({ ...on, chapter: 67, ayah: 1, bismillah: false })).toBeNull()
    expect(planIntro({ ...on, chapter: 2, ayah: 285, excerpt: true, bismillah: false })).toBeNull()
    expect(planIntro({ ...on, chapter: 2, ayah: 285, excerpt: true, play: false })).toBeNull()
  })
})

describe("Ta'awwudh clip table", () => {
  it('every QDC reciter gets an everyayah.com audhubillah.mp3 URL (own clip or the fixed Afasy fallback)', () => {
    for (const r of probe) {
      const c = taawwudhClip(r.id)
      expect(c.url).toMatch(/^https:\/\/everyayah\.com\/data\/[\w.-]+\/audhubillah\.mp3$/)
    }
  })
  it('own clips: Afasy (7, 173) and Abu Bakr al-Shatri (4); everyone else falls back to Afasy', () => {
    expect(Object.keys(TAAWWUDH_OWN).map(Number).sort((a, b) => a - b)).toEqual([4, 7, 173])
    expect(taawwudhClip(4)).toEqual({ url: 'https://everyayah.com/data/Abu_Bakr_Ash-Shaatree_128kbps/audhubillah.mp3', own: true })
    expect(taawwudhClip(7).own).toBe(true)
    const fallbackIds = probe.map((r) => r.id).filter((id) => !taawwudhClip(id).own)
    expect(fallbackIds.sort((a, b) => a - b)).toEqual([1, 2, 3, 5, 6, 9, 10, 12, 97, 161, 168])
    for (const id of fallbackIds) expect(taawwudhClip(id).url).toBe(`https://everyayah.com/data/${TAAWWUDH_FALLBACK}/audhubillah.mp3`)
  })
  it('an unknown reciter id also falls back (never nothing)', () => {
    expect(taawwudhClip(99999).own).toBe(false)
    expect(taawwudhClip(99999).url).toContain(TAAWWUDH_FALLBACK)
  })
})
