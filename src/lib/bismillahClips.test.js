import { describe, expect, it, vi } from 'vitest'
import probe from './__fixtures__/bismillah-probe.json'
import { bismillahClip, bismillahSource, decideBismillah, fileHasBismillah } from './bismillah.js'
import { FADE_IN_MS, FADE_OUT_MS, clipFilter, createManifestLoader, parseManifest, staticClipFor } from './bismillahClips.js'
import { normalizeTimings } from './timing.js'

const entry = (id, over = {}) => ({ file: `${id}.mp3`, durationMs: 2700, source: { reciterId: id, from: 0, to: 2631 }, ...over })
const manifestJson = (clips) => ({ version: 1, clips })

describe('parseManifest', () => {
  it('reads valid entries keyed by reciter id', () => {
    const m = parseManifest(manifestJson({ 10: entry(10), 173: entry(173, { source: { reciterId: 7, from: 10, to: 2800 } }) }))
    expect(Object.keys(m).sort()).toEqual(['10', '173'])
    expect(m[10]).toEqual({ file: '10.mp3', durationMs: 2700, from: 0, to: 2631 })
    expect(m[173]).toEqual({ file: '173.mp3', durationMs: 2700, from: 10, to: 2800 })
  })

  it('drops malformed entries instead of failing the whole manifest', () => {
    const m = parseManifest(manifestJson({
      10: entry(10),
      11: entry(11, { file: '../evil.mp3' }), // path escape
      12: entry(12, { file: 'x.wav' }), // not an mp3 of ours
      13: entry(13, { durationMs: 0 }),
      14: entry(14, { durationMs: 'long' }),
      15: entry(15, { source: { from: 3000, to: 100 } }), // to <= from
      16: null,
      abc: entry(1),
    }))
    expect(Object.keys(m)).toEqual(['10'])
  })

  it('anything that is not a manifest is an empty one (the SPA fallback answers index.html for a missing file)', () => {
    for (const bad of [null, undefined, 'x', 5, [], {}, { clips: null }, { clips: [] }]) expect(parseManifest(bad)).toEqual({})
  })
})

describe('staticClipFor: pick the self-hosted clip, or null so the timed cut is used', () => {
  const m = parseManifest(manifestJson({ 10: entry(10) }))
  it('returns the URL under the base path with the source window', () => {
    expect(staticClipFor(m, 10, '/')).toEqual({ url: '/audio/bismillah/10.mp3', durationMs: 2700, from: 0, to: 2631 })
    expect(staticClipFor(m, 10, '/sub/')).toMatchObject({ url: '/sub/audio/bismillah/10.mp3' })
  })
  it('is null for a reciter the manifest does not list (Dussary, unknown ids) and for an empty manifest', () => {
    expect(staticClipFor(m, 97, '/')).toBeNull()
    expect(staticClipFor({}, 10, '/')).toBeNull()
    expect(staticClipFor(undefined, 10, '/')).toBeNull()
  })
})

describe('createManifestLoader', () => {
  const ok = (body) => ({ ok: true, json: async () => body })
  it('loads once and caches', async () => {
    const f = vi.fn(async () => ok(manifestJson({ 10: entry(10) })))
    const loader = createManifestLoader(f, '/')
    const [a, b] = await Promise.all([loader.load(), loader.load()])
    expect(a[10].file).toBe('10.mp3')
    expect(b).toBe(a)
    expect(f).toHaveBeenCalledTimes(1)
    expect(f.mock.calls[0][0]).toBe('/audio/bismillah/manifest.json')
  })
  it('network error, HTTP error and non-JSON all give an empty manifest (never throws) and are retried next time', async () => {
    const f = vi.fn()
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce({ ok: false, status: 404, json: async () => ({}) })
      .mockResolvedValueOnce({ ok: true, json: async () => { throw new SyntaxError('<!doctype html>') } })
      .mockResolvedValueOnce(ok(manifestJson({ 7: entry(7) })))
    const loader = createManifestLoader(f, '/')
    expect(await loader.load()).toEqual({})
    expect(await loader.load()).toEqual({})
    expect(await loader.load()).toEqual({})
    expect(Object.keys(await loader.load())).toEqual(['7'])
    expect(f).toHaveBeenCalledTimes(4)
  })
})

describe('decideBismillah with a self-hosted clip', () => {
  const byId = new Map(probe.map((r) => [r.id, r]))
  const surahTimings = (id, ch) => normalizeTimings([byId.get(id).surahs[ch].verse1])
  const ch1 = (id) => normalizeTimings([byId.get(bismillahSource(id)).ch1.verse1, byId.get(bismillahSource(id)).ch1v2].filter(Boolean))
  const win = (id) => bismillahClip(ch1(id))
  const staticFor = (id) => ({ url: `/audio/bismillah/${id}.mp3`, durationMs: 2700, ...win(id) })

  it('plays the whole file (no stop time), from its own URL', () => {
    const d = decideBismillah({ want: true, ch1Timings: [], surahTimings: surahTimings(10, 67), staticClip: staticFor(10) })
    expect(d.play).toBe(true)
    expect(d.source).toBe('static')
    expect(d.url).toBe('/audio/bismillah/10.mp3')
    expect(d.clip).toEqual({ from: 0, to: Infinity }) // the file IS the clip: it ends by itself ('ended'), no timer
  })

  it('does not need the chapter-1 timings at all', () => {
    expect(decideBismillah({ want: true, surahTimings: surahTimings(7, 2), staticClip: staticFor(7) }).play).toBe(true)
  })

  it('still honours "not wanted" and "the surah file already opens with it"', () => {
    expect(decideBismillah({ want: false, surahTimings: surahTimings(10, 67), staticClip: staticFor(10) })).toEqual({ play: false, reason: 'not-wanted' })
    // same verdict as the timed path, decided from the clip's source window: Dussary's files open with it
    const s = { url: '/audio/bismillah/97.mp3', durationMs: 2800, from: 0, to: 2800 }
    expect(fileHasBismillah(s, surahTimings(97, 67))).toBe(true)
    expect(decideBismillah({ want: true, surahTimings: surahTimings(97, 67), staticClip: s })).toEqual({ play: false, reason: 'in-file' })
  })

  it('without a static clip it is the timed cut from the chapter-1 file, exactly as before', () => {
    const d = decideBismillah({ want: true, ch1Timings: ch1(10), surahTimings: surahTimings(10, 67) })
    expect(d.play).toBe(true)
    expect(d.source).toBe('timed')
    expect(d.clip).toEqual(win(10))
    expect(d.url).toBeUndefined()
    expect(decideBismillah({ want: true, ch1Timings: ch1(10), surahTimings: surahTimings(10, 67), staticClip: null }).source).toBe('timed')
  })

  it('the fallback after a failed load is the timed decision for the same inputs (static clip dropped)', () => {
    const inputs = { want: true, ch1Timings: ch1(10), surahTimings: surahTimings(10, 67) }
    expect(decideBismillah({ ...inputs, staticClip: staticFor(10) }).source).toBe('static')
    expect(decideBismillah({ ...inputs, staticClip: null })).toMatchObject({ play: true, source: 'timed' })
  })
})

describe('clipFilter (what the build script hands to ffmpeg)', () => {
  it('trims by sample (rounded from ms) and fades 15 ms in / 30 ms out', () => {
    expect(FADE_IN_MS).toBe(15)
    expect(FADE_OUT_MS).toBe(30)
    const f = clipFilter({ from: 0, to: 2631, sampleRate: 44100 })
    expect(f).toBe('atrim=start_sample=0:end_sample=116027,asetpts=PTS-STARTPTS,afade=t=in:st=0:d=0.015,afade=t=out:st=2.600998:d=0.03')
  })
  it('a non-zero start and an odd sample rate', () => {
    const f = clipFilter({ from: 123, to: 2751, sampleRate: 22050 })
    expect(f).toMatch(/^atrim=start_sample=2712:end_sample=60660,/) // round(0.123*22050), round(2.751*22050)
    expect(f).toMatch(/afade=t=out:st=2\.598027:d=0\.03$/) // (60660-2712)/22050 - 0.030
  })
  it('refuses a clip too short to carry both fades', () => {
    expect(() => clipFilter({ from: 100, to: 120, sampleRate: 44100 })).toThrow(/too short/)
  })
})
