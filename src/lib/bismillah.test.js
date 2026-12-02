import { describe, expect, it } from 'vitest'
import probe from './__fixtures__/bismillah-probe.json'
import { BISMILLAH_SOURCE_ALIAS, GUARD_MS, MIN_TAIL_MS, bismillahClip, bismillahSource, decideBismillah, fileHasBismillah, wantsBismillah } from './bismillah.js'
import { normalizeTimings } from './timing.js'

// probe: per reciter (QDC, `npm run probe-bismillah`) the raw verse 1 of chapters 1, 67, 32, 2
const byId = new Map(probe.map((r) => [r.id, r]))
const timingsOf = (entry) => normalizeTimings([entry.verse1])
// chapter-1 timings as the player has them: 1:1 AND 1:2 (the next ayah, where the clip must not reach)
const ch1Of = (r) => normalizeTimings([r.ch1.verse1, r.ch1v2].filter(Boolean))
const decide = (id, ch) => {
  const src = byId.get(bismillahSource(id))
  return decideBismillah({ want: true, ch1Timings: ch1Of(src), surahTimings: timingsOf(byId.get(id).surahs[ch]) })
}

describe('which reciters need the Bismillah prepended (derived from the QDC data)', () => {
  it('probes the 14 reciters', () => {
    expect(probe.map((r) => r.id).sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 5, 6, 7, 9, 10, 12, 97, 161, 168, 173])
  })
  it('only Yasser Ad-Dussary (97) already has it in every surah file; all others need it prepended', () => {
    const inFile = []
    const prepend = []
    for (const r of probe) {
      const verdicts = new Set([67, 32, 2].map((ch) => decide(r.id, ch).play))
      expect(verdicts.size, `reciter ${r.id} must decide the same for every probed surah`).toBe(1)
      ;(verdicts.has(true) ? prepend : inFile).push(r.id)
    }
    expect(inFile).toEqual([97])
    expect(prepend).toHaveLength(13)
  })
  it('Shuraim (10) and Afasy (7), as reported: verse 1 starts at 0 ms, so the Bismillah is prepended', () => {
    for (const id of [10, 7]) {
      const d = decide(id, 67)
      expect(d.play).toBe(true)
      expect(d.clip.from).toBeLessThan(200)
      expect(d.clip.to - d.clip.from).toBeGreaterThan(2000)
    }
  })
  it('AbdulBaset Mujawwad (1): verse 1 starts after a 2-3 s SILENT lead-in, which is not a Bismillah (6.3 s) -> prepend', () => {
    expect(decide(1, 67).play).toBe(true)
    expect(decide(1, 32).play).toBe(true)
  })
  it('Dussary: verse 1 starts at 7.39 / 3.16 / 3.08 s, longer than his 2.8 s Bismillah -> skip', () => {
    for (const ch of [67, 32, 2]) expect(decide(97, ch)).toEqual({ play: false, reason: 'in-file' })
  })
  it('Afasy "streaming" (173) has no usable 1:1 window: it borrows Afasy murattal (7) and still gets a Bismillah', () => {
    expect(BISMILLAH_SOURCE_ALIAS[173]).toBe(7)
    expect(bismillahSource(173)).toBe(7)
    expect(bismillahClip(timingsOf(byId.get(173).ch1))).toBeNull() // the reason for the alias
    expect(decide(173, 67).play).toBe(true)
    expect(bismillahSource(10)).toBe(10)
  })
  it('the clip never reaches into 1:2: it ends at most TAIL_MS after the last word of 1:1', () => {
    for (const r of probe) {
      const t = timingsOf(r.ch1)
      const clip = bismillahClip(t)
      if (!clip) continue
      const v = t.find((x) => x.ayah === 1)
      expect(clip.to).toBeLessThanOrEqual(v.to)
      const lastEnd = Math.max(...v.segments.map((s) => s[2]), 0)
      if (lastEnd > v.from) expect(clip.to).toBeLessThanOrEqual(lastEnd + 200)
    }
  })
})

// Root cause of "an extra sound after the Bismillah" (Shuraim, the default): his 1:1 window is 0-2760 ms, last word ends at
// 2551 ms, so the clip ended at 2551 + 200 = 2751 ms - exactly where 1:2 opens (his audio: digital silence 2730-2750 ms, the
// attack of "Al-hamdu" at 2750 ms). The stop timer overshoots, so the first 2-22 ms of 1:2 (measured in Chromium) played; with
// the timer throttled and only 'timeupdate' stopping the clip the overshoot was 60-112 ms.
describe('the clip stops well before the next ayah opens (no leak of "Al-hamdu" after the Bismillah)', () => {
  it('Shuraim (10): 1:1 0-2760, last word 2551, 1:2 opens at 2751 -> the clip ends GUARD_MS before 1:2, not at it', () => {
    const t = ch1Of(byId.get(10))
    expect(t.find((x) => x.ayah === 2).from).toBe(2751)
    const clip = bismillahClip(t)
    expect(clip.to).toBe(2751 - GUARD_MS)
    expect(clip.to).toBeGreaterThanOrEqual(2551 + MIN_TAIL_MS) // still covers the last word of the Bismillah + a short tail
  })
  it('every reciter: the clip ends at least GUARD_MS before 1:2 opens, except where that would leave under MIN_TAIL_MS after the last word', () => {
    for (const r of probe) {
      const t = ch1Of(r)
      const clip = bismillahClip(t)
      if (!clip) continue
      const v1 = t.find((x) => x.ayah === 1)
      const v2 = t.find((x) => x.ayah === 2)
      const lastEnd = Math.max(...v1.segments.map((s) => s[2]), 0)
      if (v2) expect(clip.to, `reciter ${r.id}`).toBeLessThanOrEqual(Math.max(v2.from - GUARD_MS, lastEnd + MIN_TAIL_MS))
      expect(clip.to, `reciter ${r.id}`).toBeGreaterThanOrEqual(Math.min(lastEnd + MIN_TAIL_MS, v1.to)) // never truncates the last word's segment
    }
  })
  it('synthetic: a next ayah opening right where the tail would end; the guard pulls the end back', () => {
    const t = normalizeTimings([
      { verse_key: '1:1', timestamp_from: 0, timestamp_to: 3000, segments: [[1, 100, 700], [2, 700, 1500], [3, 1500, 2100], [4, 2100, 2500]] },
      { verse_key: '1:2', timestamp_from: 2700, timestamp_to: 6000, segments: [[1, 2750, 3300]] },
    ])
    expect(bismillahClip(t)).toEqual({ from: 0, to: 2700 - GUARD_MS }) // the tail alone would give 2700
  })
  it('keeps MIN_TAIL_MS after the last word even when 1:2 opens right after it', () => {
    const t = normalizeTimings([
      { verse_key: '1:1', timestamp_from: 0, timestamp_to: 2600, segments: [[1, 100, 700], [2, 700, 1500], [3, 1500, 2100], [4, 2100, 2500]] },
      { verse_key: '1:2', timestamp_from: 2560, timestamp_to: 6000, segments: [[1, 2600, 3300]] },
    ])
    expect(bismillahClip(t)).toEqual({ from: 0, to: 2500 + MIN_TAIL_MS })
  })
  it('without a 1:2 in the data the old rule (last word + tail, <= verse end) still applies', () => {
    const t = normalizeTimings([{ verse_key: '1:1', timestamp_from: 0, timestamp_to: 3000, segments: [[1, 100, 700], [4, 2300, 2500]] }])
    expect(bismillahClip(t)).toEqual({ from: 0, to: 2700 })
  })
})

describe('when a Bismillah is wanted', () => {
  const base = { enabled: true, chapter: 67, ayah: 1 }
  it('plays for a surah from ayah 1', () => expect(wantsBismillah(base)).toBe(true))
  it('not for surah 1 (its ayah 1 IS the Bismillah) or surah 9 (none)', () => {
    expect(wantsBismillah({ ...base, chapter: 1 })).toBe(false)
    expect(wantsBismillah({ ...base, chapter: 9 })).toBe(false)
  })
  it('not when jumping into the middle of a surah (ayah > 1)', () => expect(wantsBismillah({ ...base, ayah: 2 })).toBe(false))
  it('not when the setting is off, or when starting paused', () => {
    expect(wantsBismillah({ ...base, enabled: false })).toBe(false)
    expect(wantsBismillah({ ...base, play: false })).toBe(false)
  })
  it('every other surah (2..8, 10..114) qualifies', () => {
    const ok = Array.from({ length: 114 }, (_, i) => i + 1).filter((c) => wantsBismillah({ ...base, chapter: c }))
    expect(ok).toHaveLength(112)
  })
})

describe('decideBismillah edge cases', () => {
  const ch1 = normalizeTimings([{ verse_key: '1:1', timestamp_from: 0, timestamp_to: 3000, segments: [[1, 100, 700], [2, 700, 1500], [3, 1500, 2300], [4, 2300, 2800]] }])
  it('clip ends at the last word + tail, not at the verse end', () => expect(bismillahClip(ch1)).toEqual({ from: 0, to: 3000 }))
  it('no chapter-1 data -> no clip', () => expect(decideBismillah({ want: true, ch1Timings: [], surahTimings: [] })).toEqual({ play: false, reason: 'no-clip' }))
  it('not wanted -> nothing', () => expect(decideBismillah({ want: false, ch1Timings: ch1, surahTimings: [] }).play).toBe(false))
  it('a surah whose ayah 1 starts at 1.9 s of a 3 s Bismillah (>= 60 %) is treated as having it', () => {
    expect(fileHasBismillah({ from: 0, to: 3000 }, [{ ayah: 1, from: 1900, to: 5000, segments: [] }])).toBe(true)
    expect(fileHasBismillah({ from: 0, to: 3000 }, [{ ayah: 1, from: 1700, to: 5000, segments: [] }])).toBe(false)
  })
})
