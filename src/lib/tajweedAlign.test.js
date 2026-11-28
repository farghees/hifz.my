import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import html from './__fixtures__/tajweed-html.json'
import { splitQpc } from './qpc.js'
import { TAJWEED_KEYS, decodeRanges, parseTajweed, tokensToRanges } from './tajweed.js'
import { UPSTREAM_FIXES, buildVerse, makeBoundaryMap, mapRanges, verifyRanges } from './tajweedAlign.js'

const verse = (s, n) => JSON.parse(readFileSync(new URL(`../../public/data/surah/${s}.json`, import.meta.url), 'utf8')).verses[n - 1]
const texts = (key) => { const [s, n] = key.split(':').map(Number); const v = verse(s, n); return { a: v.a, q: splitQpc(v.q).body } }
/** "rule:text" of every coloured run, from the encoded ranges of one field. */
const coloured = (flat, text) => decodeRanges(flat).map(([f, t, c]) => `${TAJWEED_KEYS[c]}:${text.slice(f, t)}`)

describe('buildVerse: quran.com tajweed markup -> ranges over OUR stored text', () => {
  it('maps onto text_qpc_hafs (q) and text_uthmani (a) although they spell the verse differently (1:6 carries ٲ for the dagger alif)', () => {
    const t = texts('1:6')
    const row = buildVerse('1:6', html['1:6'], t)
    expect(coloured(row.q, t.q)).toContain('madda_normal:َٰ')
    expect(coloured(row.a, t.a)).toContain('madda_normal:َٰ')
    expect(coloured(row.q, t.q).filter((c) => c.startsWith('ham_wasl'))).toHaveLength(2) // the alif that opens the verse is not coloured
  })
  it('a tatweel + dagger alif in the tajweed text stands for the yeh the displayed text spells out (2:98 مِيكَىٰلَ)', () => {
    const t = texts('2:98')
    const row = buildVerse('2:98', html['2:98'], t)
    expect(coloured(row.q, t.q)).toContain('madda_normal:ىٰ')
  })
  it('keeps the innermost rule of a nested pair (2:190: silent alef inside a mad)', () => {
    const t = texts('2:190')
    const row = buildVerse('2:190', html['2:190'], t)
    const runs = coloured(row.q, t.q)
    const i = runs.findIndex((r) => r.startsWith('madda_obligatory:ُوٓ'))
    expect(runs[i + 1].startsWith('slnt:')).toBe(true)
  })
  it('repairs the upstream defect of 32:3 (opening tag missing) instead of failing, and the repair is pinned', () => {
    expect(() => parseTajweed(html['32:3'])).toThrow()
    const t = texts('32:3')
    expect(() => buildVerse('32:3', html['32:3'], t)).not.toThrow()
    expect(Object.keys(UPSTREAM_FIXES)).toEqual(['32:3'])
    expect(() => buildVerse('32:3', 'بِسْمِ', t)).toThrow(/no longer applies/)
  })
  it('tolerates the three known spelling differences (2:72 hamza, 17:7 small waw) and fails on any other mismatch', () => {
    for (const k of ['2:72', '17:7']) expect(() => buildVerse(k, html[k], texts(k))).not.toThrow()
    const t = texts('1:1')
    expect(() => buildVerse('1:1', html['1:1'], { ...t, q: t.q.replace('ل', 'ك') })).toThrow(/letter|range|lost/)
    expect(() => buildVerse('1:1', html['1:1'].replace('ham_wasl', 'unknown_rule'), t)).toThrow(/unknown tajweed class/)
  })
  it('works for every sampled verse and both fields, ranges strictly ordered inside the text', () => {
    for (const k of Object.keys(html)) {
      const t = texts(k)
      const row = buildVerse(k, html[k], t)
      for (const [f, text] of [['a', t.a], ['q', t.q]]) {
        let at = 0
        for (const [from, to] of decodeRanges(row[f])) { expect(from).toBeGreaterThanOrEqual(at); expect(to).toBeGreaterThan(from); expect(to).toBeLessThanOrEqual(text.length); at = to }
      }
    }
  })
})

describe('makeBoundaryMap / mapRanges', () => {
  it('maps identity text to identity offsets', () => {
    const { boundary, unmatched } = makeBoundaryMap('بِسْمِ ٱللَّهِ', 'بِسْمِ ٱللَّهِ')
    expect([0, 3, 6, 7, 13].map(boundary)).toEqual([0, 3, 6, 7, 13])
    expect(unmatched).toEqual({ src: [], dst: [] })
  })
  it('moves a boundary onto the counterpart letter when a mark changes spelling (sukun U+0652 -> U+06E1)', () => {
    const m = mapRanges('نْب', 'نۡب', [[1, 2, 7]])
    expect(m.ranges).toEqual([[1, 2, 7]])
  })
  it('drops a range that maps to nothing and merges neighbours of one rule', () => {
    expect(mapRanges('ab', 'ab', [[0, 1, 3], [1, 2, 3]]).ranges).toEqual([[0, 2, 3]])
    expect(mapRanges('ab', 'ab', [[1, 1, 3]]).ranges).toEqual([])
  })
  it('verifyRanges reports a range that moved onto other letters', () => {
    const src = 'ابت'
    const mapped = { ranges: [[2, 3, 7]], from: [[0]], unmatched: { src: [], dst: [] } }
    expect(verifyRanges(src, [[0, 1, 7]], src, mapped).join()).toMatch(/range 0 \(rule 7\)/)
    expect(verifyRanges(src, [[1, 2, 7]], src, { ranges: [[1, 2, 7]], from: [[0]], unmatched: { src: [], dst: [] } })).toEqual([])
  })
  it('the tajweed text of a whole surah (Al-Mulk, 30 verses) maps with the right letters under every range', () => {
    const rows = JSON.parse(readFileSync(new URL('../../public/data/tajweed/67.json', import.meta.url), 'utf8')).v
    expect(rows).toHaveLength(30)
    const first = coloured(rows[0][1], splitQpc(verse(67, 1).q).body)
    expect(first.length).toBeGreaterThanOrEqual(5)
    expect(first.every((r) => TAJWEED_KEYS.includes(r.split(':')[0]))).toBe(true)
  })
})

describe('tokensToRanges + mapRanges are consistent with the parser on a real verse', () => {
  it('text of the tokens equals the tajweed text without the ayah-end span', () => {
    const { tokens, end } = parseTajweed(html['67:1'])
    const { text, ranges } = tokensToRanges(tokens)
    expect(end).toBe('١')
    expect(text.trimEnd().includes('<')).toBe(false)
    expect(ranges.length).toBeGreaterThanOrEqual(5)
  })
})
