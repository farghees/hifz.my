import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createElement } from 'react'
import { renderToString } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { TAJWEED_RULES } from '../lib/tajweed.js'
import { I18nProvider, useLang, useT } from './I18nContext.jsx'
import { DEFAULT_LANG, DICTIONARIES, format, LANGS, LANG_NAMES, makeT, normalizeLang, translate } from './translate.js'
import { surahMeaning } from './meaning.js'

const keysOf = (lang) => Object.keys(DICTIONARIES[lang]).sort()
const placeholders = (s) => [...s.matchAll(/\{(\w+)(?:\s*,\s*plural)?/g)].map((m) => m[1]).sort()

describe('dictionaries', () => {
  it('ships English (default), Malay and Indonesian', () => {
    expect(DEFAULT_LANG).toBe('en')
    expect(LANGS).toEqual(['en', 'ms', 'id'])
    for (const l of LANGS) expect(LANG_NAMES[l]).toBeTruthy()
  })

  it('all dictionaries have exactly the same key set', () => {
    const en = keysOf('en')
    expect(en.length).toBeGreaterThan(200)
    for (const l of ['ms', 'id']) {
      const have = new Set(keysOf(l))
      expect(en.filter((k) => !have.has(k)), `${l} is missing keys`).toEqual([])
      expect(keysOf(l).filter((k) => !DICTIONARIES.en[k]), `${l} has extra keys`).toEqual([])
    }
  })

  it('no empty values, and every translation uses the same {placeholders} as English', () => {
    for (const l of LANGS) {
      for (const [k, v] of Object.entries(DICTIONARIES[l])) {
        expect(typeof v === 'string' && v.trim().length > 0, `${l}:${k} is empty`).toBe(true)
        expect(placeholders(v), `${l}:${k} placeholders`).toEqual(placeholders(DICTIONARIES.en[k]))
      }
    }
  })

  it('has a name and hint for every tajweed rule, and every legend group / place', () => {
    for (const l of LANGS) {
      for (const r of TAJWEED_RULES) {
        expect(DICTIONARIES[l][`tajweed.rule.${r.key}.label`], `${l} ${r.key} label`).toBeTruthy()
        expect(DICTIONARIES[l][`tajweed.rule.${r.key}.hint`], `${l} ${r.key} hint`).toBeTruthy()
      }
      for (const g of ['silent', 'mad', 'nun', 'mim', 'other']) expect(DICTIONARIES[l][`tajweed.group.${g}`]).toBeTruthy()
      for (const p of ['makkah', 'madinah']) expect(DICTIONARIES[l][`place.${p}`]).toBeTruthy()
    }
    for (const l of LANGS) expect(new Set(TAJWEED_RULES.map((r) => DICTIONARIES[l][`tajweed.rule.${r.key}.label`])).size).toBe(TAJWEED_RULES.length)
  })

  it('every t("literal.key") used in the source exists', () => {
    const files = []
    const walk = (dir) => {
      for (const n of readdirSync(dir)) {
        const p = join(dir, n)
        if (statSync(p).isDirectory()) { if (n !== 'i18n' && n !== '__fixtures__') walk(p) } else if (/\.jsx?$/.test(n) && !/\.test\./.test(n)) files.push(p)
      }
    }
    walk(fileURLToPath(new URL('..', import.meta.url)))
    const used = new Set()
    for (const f of files) for (const m of readFileSync(f, 'utf8').matchAll(/\bt\(\s*'([\w.]+)'/g)) used.add(m[1])
    expect(used.size).toBeGreaterThan(100)
    expect([...used].filter((k) => !(k in DICTIONARIES.en))).toEqual([])
  })
})

describe('format / translate', () => {
  it('interpolates {name}; unknown params become empty', () => {
    expect(format('Hello {name}!', { name: 'Hifz' })).toBe('Hello Hifz!')
    expect(format('a {x} b', {})).toBe('a  b')
    expect(format('{n} ayat', { n: 0 })).toBe('0 ayat')
  })

  it('plurals: English one/other, "#" is the number, nested placeholders work', () => {
    const p = '{n, plural, one {# surah} other {# surahs}}'
    expect(format(p, { n: 1 }, 'en')).toBe('1 surah')
    expect(format(p, { n: 4 }, 'en')).toBe('4 surahs')
    expect(format(p, { n: 0 }, 'en')).toBe('0 surahs')
    expect(format('{n, plural, =0 {none} one {one {x}} other {many}}', { n: 1, x: 'y' }, 'en')).toBe('one y')
    expect(format('{n, plural, =0 {none} other {many}}', { n: 0 }, 'en')).toBe('none')
    expect(format('{n, plural, one {# verse} other {# verses}}', { n: 1234 }, 'en')).toBe('1,234 verses')
  })

  it('the summary line: 4 surah, 3 excerpts, total 30m', () => {
    const t = makeT('en')
    const line = [t('pl.countSurahs', { n: 4 }), t('pl.countExcerpts', { n: 3 }), t('pl.total', { time: t('time.m', { m: 30 }) })].join(' · ')
    expect(line).toBe('4 surahs · 3 excerpts · total 30m')
    expect(makeT('en')('pl.countSurahs', { n: 1 })).toBe('1 surah')
    const ms = makeT('ms')
    expect([ms('pl.countSurahs', { n: 4 }), ms('pl.countExcerpts', { n: 3 })].join(' · ')).toBe('4 surah · 3 petikan')
  })

  it('translates per language', () => {
    expect(translate('en', 'header.settings')).toBe('Open settings')
    expect(translate('ms', 'header.settings')).toBe('Buka tetapan')
    expect(translate('id', 'header.settings')).toBe('Buka pengaturan')
    expect(translate('en', 'surah.verses', { n: 7 })).toBe('7 verses')
    expect(translate('ms', 'surah.verses', { n: 7 })).toBe('7 ayat')
  })

  it('a key missing from the active language falls back to English', () => {
    const saved = DICTIONARIES.ms['app.skip']
    delete DICTIONARIES.ms['app.skip']
    try { expect(translate('ms', 'app.skip')).toBe(DICTIONARIES.en['app.skip']) } finally { DICTIONARIES.ms['app.skip'] = saved }
  })

  it('an unknown key never shows the raw key in production (empty), is visible in development', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      vi.stubEnv('DEV', false)
      expect(translate('en', 'no.such.key')).toBe('')
      vi.stubEnv('DEV', true)
      expect(translate('en', 'no.such.key')).toBe('no.such.key')
    } finally { vi.unstubAllEnvs(); warn.mockRestore() }
  })

  it('an unknown language is treated as English', () => {
    expect(normalizeLang('fr')).toBe('en')
    expect(normalizeLang(undefined)).toBe('en')
    expect(normalizeLang('id')).toBe('id')
    expect(makeT('xx')('header.settings')).toBe('Open settings')
  })
})

describe('surah meanings', () => {
  const c = { en: 'The Cow', ms: 'Lembu Betina\n' }
  it('English meaning for en; Malay (trimmed) for ms and, lacking a list of its own, id', () => {
    expect(surahMeaning(c, 'en')).toBe('The Cow')
    expect(surahMeaning(c, 'ms')).toBe('Lembu Betina')
    expect(surahMeaning(c, 'id')).toBe('Lembu Betina')
  })
})

describe('useT / useLang', () => {
  function Probe() {
    const t = useT()
    const { lang, locale } = useLang()
    return createElement('p', null, `${lang}|${locale}|${t('header.settings')}|${t('surah.verses', { n: 2 })}`)
  }
  const html = (lang) => renderToString(lang === undefined ? createElement(Probe) : createElement(I18nProvider, { lang }, createElement(Probe)))

  it('defaults to English without a provider', () => {
    expect(html()).toContain('en|en|Open settings|2 verses')
  })
  it('follows the provider language', () => {
    expect(html('ms')).toContain('ms|ms-MY|Buka tetapan|2 ayat')
    expect(html('id')).toContain('id|id-ID|Buka pengaturan|2 ayat')
    expect(html('en')).toContain('en|en|Open settings|2 verses')
  })
  it('an unsupported language falls back to English', () => {
    expect(html('de')).toContain('en|en|Open settings|2 verses')
  })
})
