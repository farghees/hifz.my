import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { splitWordsEx } from './text.js'
import { findAyahIndex, findWordIndex, normalizeTimings } from './timing.js'

// Real QDC data: Sa'ud ash-Shuraym (recitation 10), As-Sajdah 32:7 (+ the neighbouring ayah boundaries).
const RAW = [
  { verse_key: '32:6', timestamp_from: 51664, timestamp_to: 56794, segments: [[1, 51775, 52365]] },
  { verse_key: '32:7', timestamp_from: 56785, timestamp_to: 64005, segments: [[1, 56886, 57816], [2, 57826, 58286], [3, 58296, 58716], [4, 58726, 59296], [5, 59306, 60186], [6, 60196, 60806], [7, 60816, 61296], [8, 61306, 62406], [9, 62416, 62906], [10, 62916, 63706]] },
  { verse_key: '32:8', timestamp_from: 63996, timestamp_to: 70326, segments: [[1, 64196, 64726]] },
]
const timings = normalizeTimings(RAW)
const wordAt = (ms) => { const i = findAyahIndex(timings, ms); return i < 0 ? [0, 0] : [timings[i].ayah, findWordIndex(timings[i].segments, ms)] }

describe('recitation time -> ayah + word (karaoke)', () => {
  it('lights the word whose segment has started, and holds it through the gap to the next one', () => {
    expect(wordAt(56800)).toEqual([7, 0]) // ayah started, first word not yet
    expect(wordAt(56886)).toEqual([7, 1])
    expect(wordAt(57820)).toEqual([7, 1]) // 10 ms gap between word 1 and 2
    expect(wordAt(57826)).toEqual([7, 2])
    expect(wordAt(60500)).toEqual([7, 6])
    expect(wordAt(63900)).toEqual([7, 10]) // after the last word ends, still the last
  })
  it('hands over to the next ayah in the 9 ms overlap between ayah windows', () => {
    expect(wordAt(63990)).toEqual([7, 10])
    expect(wordAt(64000)).toEqual([8, 0])
    expect(wordAt(64200)).toEqual([8, 1])
  })
  it('times are chapter-file times: an intro clip (Ta\'awwudh/Bismillah) never shifts them, nothing is lit before the first ayah', () => {
    expect(wordAt(0)).toEqual([0, 0])
    expect(wordAt(51000)).toEqual([0, 0])
  })
  it('the segment count equals our word split of 32:7 (so the highlight is enabled), in both Arabic fonts', () => {
    const v = JSON.parse(readFileSync(new URL('../../public/data/surah/32.json', import.meta.url), 'utf8')).verses[6]
    const max = timings[1].segments.length
    expect(splitWordsEx(v.a, 'a').words.length).toBe(max)
    expect(splitWordsEx(v.q.split(/\s*[٠-٩]+$/)[0], 'q').words.length).toBeGreaterThanOrEqual(max)
  })
})

// The lit word must be visible. Regression: the rule was `.ar .w.on`, and mushaf runs (.mushaf-run) are not `.ar`, so in the
// mushaf the lit word had no style at all and only the whole-ayah wash showed.
const css = readFileSync(new URL('../styles/reader.css', import.meta.url), 'utf8')
const tokens = readFileSync(new URL('../styles/tokens.css', import.meta.url), 'utf8')
const lin = (c) => { const x = c / 255; return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4 }
const lum = (h) => { const [r, g, b] = [1, 3, 5].map((i) => lin(parseInt(h.slice(i, i + 2), 16))); return 0.2126 * r + 0.7152 * g + 0.0722 * b }
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05) }
const tok = (block, n) => new RegExp(`${n}:\\s*(#[0-9a-fA-F]{6})`).exec(block)[1]

describe('recited-word highlight styling', () => {
  it('is not scoped to .ar: it applies in the mushaf too', () => {
    const rule = css.split('\n').find((l) => /\.w\.on\s*\{/.test(l))
    expect(rule).toBeTruthy()
    expect(rule).not.toMatch(/\.ar\b/)
    expect(rule).toMatch(/background:\s*var\(--wh-bg\)/)
  })
  it.each([
    ['dark', /:root,\s*:root\[data-theme='dark'\] \{([\s\S]*?)\n\}/],
    ['light', /:root\[data-theme='light'\] \{([\s\S]*?)\n\}/],
  ])('%s theme: ink on the pill >= 4.5:1 and the pill stands out from the ayah wash and page (>= 3:1)', (_, re) => {
    const b = re.exec(tokens)[1]
    expect(ratio(tok(b, '--wh-ink'), tok(b, '--wh-bg'))).toBeGreaterThanOrEqual(4.5)
    expect(ratio(tok(b, '--wh-bg'), tok(b, '--wash'))).toBeGreaterThanOrEqual(3)
    expect(ratio(tok(b, '--wh-bg'), tok(b, '--paper'))).toBeGreaterThanOrEqual(3)
  })
})
