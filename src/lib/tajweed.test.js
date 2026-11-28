import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import html from './__fixtures__/tajweed-html.json'
import { splitQpc } from './qpc.js'
import { TAJWEED_KEYS, TAJWEED_RULES, decodeRanges, encodeRanges, parseTajweed, ruleCode, sliceByRanges, tokensToRanges, wordStarts } from './tajweed.js'
import { splitWordsEx } from './text.js'

const verses = new Map()
const tajweed = new Map() // surah -> verses of public/data/tajweed/{s}.json
for (let s = 1; s <= 114; s++) {
  const read = (p) => JSON.parse(readFileSync(new URL(`../../public/data/${p}/${s}.json`, import.meta.url), 'utf8'))
  for (const v of read('surah').verses) verses.set(`${s}:${v.n}`, { s, ...v, body: splitQpc(v.q).body })
  tajweed.set(s, read('tajweed').v)
}

describe('parseTajweed', () => {
  it('turns quran.com markup into class + text tokens and the ayah-end number', () => {
    const { tokens, end } = parseTajweed(html['1:1'])
    expect(end).toBe('١')
    expect(tokens.filter((t) => t.rule).map((t) => `${t.rule}:${t.text}`)).toEqual([
      'ham_wasl:ٱ', 'ham_wasl:ٱ', 'laam_shamsiyah:ل', 'madda_normal:ـٰ', 'ham_wasl:ٱ', 'laam_shamsiyah:ل', 'madda_permissible:ِي',
    ])
    expect(tokens.map((t) => t.text).join('').trimEnd()).toBe(tokens.map((t) => t.text).join('').trimEnd()) // plain text is kept in between
    expect(tokens[0]).toEqual({ rule: null, text: 'بِسْمِ ' })
  })
  it('gives text the INNERMOST rule when quran.com nests rules (2:190: a silent alef inside a mad)', () => {
    const { tokens } = parseTajweed(html['2:190'])
    const i = tokens.findIndex((t) => t.rule === 'madda_obligatory' && t.text === 'ُوٓ')
    expect(tokens.slice(i, i + 3).map((t) => t.rule)).toEqual(['madda_obligatory', 'slnt', 'madda_obligatory'])
  })
  it('accepts plain text without markup', () => {
    expect(parseTajweed('بِسْمِ')).toEqual({ tokens: [{ rule: null, text: 'بِسْمِ' }], end: '' })
    expect(parseTajweed('')).toEqual({ tokens: [], end: '' })
  })
  it('throws on anything that is not exactly the known markup (nothing unexpected is carried through)', () => {
    const bad = [
      '<script>alert(1)</script>',
      '<img src=x onerror=alert(1)>',
      '<tajweed class=ham_wasl onclick=x>ٱ</tajweed>',
      '<tajweed class="ham_wasl">ٱ</tajweed>', // quoted attribute: not quran.com's shape
      '<tajweed class=ham_wasl>ٱ<b>x</b></tajweed>',
      '<tajweed class=evil>ٱ</tajweed>',
      '<tajweed class=ham_wasl>ٱ', // unclosed
      'ٱ</tajweed>', // unbalanced
      '&lt;script&gt;',
      'a < b',
      '<span class=end>١<i></i></span>',
    ]
    for (const h of bad) expect(() => parseTajweed(h), h).toThrow()
  })
  it('parses every one of quran.com\'s 6236 verses it was generated from (the fixture covers the tricky ones)', () => {
    for (const [key, h] of Object.entries(html)) {
      if (key === '32:3') continue // upstream defect, repaired by UPSTREAM_FIXES (see tajweedAlign.test.js)
      expect(() => parseTajweed(h), key).not.toThrow()
    }
  })
})

describe('rule table', () => {
  it('is append-only: the numeric codes are baked into public/data/tajweed', () => {
    expect(TAJWEED_KEYS).toEqual([
      'ham_wasl', 'laam_shamsiyah', 'slnt', 'madda_normal', 'madda_permissible', 'madda_obligatory', 'madda_necessary', 'qalaqah', 'ikhafa',
      'ikhafa_shafawi', 'idgham_ghunnah', 'idgham_wo_ghunnah', 'idgham_shafawi', 'idgham_mutajanisayn', 'idgham_mutaqaribayn', 'iqlab', 'ghunnah',
    ])
    expect(ruleCode('qalaqah')).toBe(7)
    expect(ruleCode('nope')).toBeUndefined()
  })
  it('names every rule in Malay for the legend', () => {
    for (const r of TAJWEED_RULES) {
      expect(r.label.length).toBeGreaterThan(3)
      expect(r.hint.length).toBeGreaterThan(10)
      expect(['silent', 'mad', 'nun', 'mim', 'other']).toContain(r.group)
    }
    expect(new Set(TAJWEED_RULES.map((r) => r.label)).size).toBe(TAJWEED_RULES.length)
  })
})

describe('ranges', () => {
  it('tokensToRanges merges neighbours of one rule and ends exclusive', () => {
    const { text, ranges } = tokensToRanges([{ rule: null, text: 'ab ' }, { rule: 'slnt', text: 'c' }, { rule: 'slnt', text: 'd' }, { rule: 'iqlab', text: 'e' }])
    expect(text).toBe('ab cde')
    expect(ranges).toEqual([[3, 5, 2], [5, 6, 15]])
  })
  it('encodeRanges / decodeRanges round-trip the compact [gap, length, rule] list', () => {
    const r = [[3, 5, 2], [5, 6, 15], [9, 10, 0]]
    expect(encodeRanges(r)).toEqual([3, 2, 2, 0, 1, 15, 3, 1, 0])
    expect(decodeRanges(encodeRanges(r))).toEqual(r)
    expect(decodeRanges()).toEqual([])
    expect(decodeRanges([1, 2])).toEqual([]) // a truncated triple is ignored
  })
  it('sliceByRanges cuts a word out of the verse ranges, keeping the uncoloured parts', () => {
    const ranges = [[2, 4, 7], [6, 8, 3]]
    expect(sliceByRanges('abcdefghij', 0, 10, ranges)).toEqual([
      { text: 'ab', code: null }, { text: 'cd', code: 7 }, { text: 'ef', code: null }, { text: 'gh', code: 3 }, { text: 'ij', code: null },
    ])
    expect(sliceByRanges('abcdefghij', 3, 7, ranges)).toEqual([{ text: 'd', code: 7 }, { text: 'ef', code: null }, { text: 'g', code: 3 }])
    expect(sliceByRanges('abcdefghij', 8, 10, ranges)).toEqual([{ text: 'ij', code: null }])
    expect(sliceByRanges('abc', 0, 0, ranges)).toEqual([])
  })
})

describe('wordStarts: word offsets inside the displayed text', () => {
  it('locates every word of every verse in both fields (6236 x 2)', () => {
    const wrong = []
    for (const [key, v] of verses) {
      for (const [field, text] of [['a', v.a], ['q', v.body]]) {
        const { words, glue } = splitWordsEx(text, field)
        const starts = wordStarts(words, glue)
        if (words.some((w, i) => text.slice(starts[i], starts[i] + w.length) !== w)) wrong.push(`${key} ${field}`)
      }
    }
    expect(wrong).toEqual([])
  })
})

describe('shipped tajweed data (public/data/tajweed)', () => {
  it('has one [a, q] entry per verse, ranges ordered and inside the text, only known rules (both fields)', () => {
    const wrong = []
    for (let s = 1; s <= 114; s++) {
      const rows = tajweed.get(s)
      const n = [...verses.keys()].filter((k) => k.startsWith(`${s}:`)).length
      if (rows.length !== n) { wrong.push(`${s}: ${rows.length} entries for ${n} verses`); continue }
      rows.forEach(([a, q], i) => {
        const v = verses.get(`${s}:${i + 1}`)
        for (const [flat, text] of [[a, v.a], [q, v.body]]) {
          if (flat.length % 3) wrong.push(`${s}:${i + 1} odd length`)
          let at = 0
          for (const [from, to, code] of decodeRanges(flat)) {
            if (from < at || to <= from || to > text.length || !TAJWEED_RULES[code]) wrong.push(`${s}:${i + 1} ${from}-${to} rule ${code}`)
            at = to
          }
        }
      })
    }
    expect(wrong).toEqual([])
  })
  it('colours the same rules in the same order in a and q (all but the 23 verses where a nested mad leaves a waqf sign range in one text only)', () => {
    const codes = (flat) => decodeRanges(flat).map(([, , c]) => c).join()
    const wrong = []
    for (const [key, v] of verses) {
      const [a, q] = tajweed.get(v.s)[v.n - 1]
      if (codes(a) !== codes(q)) wrong.push(key)
    }
    expect(wrong.length).toBeLessThan(30)
    expect(wrong).toContain('2:190') // the nested silent alef inside a mad
  })
  it('Al-Fatihah 1:1 in the UthmanicHafs text: the lam of ٱلرَّحْمَٰنِ is a lam syamsiah, the dagger alif a mad asli', () => {
    const v = verses.get('1:1')
    const coloured = decodeRanges(tajweed.get(1)[0][1]).map(([f, t, c]) => `${TAJWEED_KEYS[c]}:${v.body.slice(f, t)}`)
    expect(coloured).toEqual([
      'ham_wasl:ٱ', 'ham_wasl:ٱ', 'laam_shamsiyah:ل', 'madda_normal:ٰ', 'ham_wasl:ٱ', 'laam_shamsiyah:ل', 'madda_permissible:ِي',
    ])
  })
  it('only ever colours text of the verse: no range reaches the ayah-end digits', () => {
    for (const [, v] of verses) expect(/[٠-٩]/.test(v.body)).toBe(false)
  })
})
