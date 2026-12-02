// Tiny i18n core (pure, no React). A dictionary is a flat { 'section.key': 'text' } object.
// Text supports {name} interpolation and ICU-style plurals:  {n, plural, one {# verse} other {# verses}}
// ("#" is the number). Missing key in the active language -> English; missing everywhere -> '' in production
// (a raw key is never shown to users), the key itself in development so the mistake is visible.
import en from './en.js'
import id from './id.js'
import ms from './ms.js'

export const DEFAULT_LANG = 'en'
export const DICTIONARIES = { en, ms, id }
export const LANGS = Object.keys(DICTIONARIES)
/** Endonyms: always shown in their own language, never translated. */
export const LANG_NAMES = { en: 'English', ms: 'Bahasa Melayu', id: 'Bahasa Indonesia' }
/** BCP-47 locales for Intl number / date formatting. */
export const LOCALES = { en: 'en', ms: 'ms-MY', id: 'id-ID' }

export const normalizeLang = (v) => (LANGS.includes(v) ? v : DEFAULT_LANG)

/** Index of the "}" matching the "{" at `open`, or -1. */
function closeOf(s, open) {
  let depth = 0
  for (let i = open; i < s.length; i++) {
    if (s[i] === '{') depth++
    else if (s[i] === '}' && --depth === 0) return i
  }
  return -1
}

/** "one {# verse} other {# verses}" -> { one: '# verse', other: '# verses' } */
function parseForms(src) {
  const forms = {}
  let i = 0
  while (i < src.length) {
    const open = src.indexOf('{', i)
    if (open < 0) break
    const close = closeOf(src, open)
    if (close < 0) break
    forms[src.slice(i, open).trim()] = src.slice(open + 1, close)
    i = close + 1
  }
  return forms
}

function pluralCategory(lang, n) {
  try { return new Intl.PluralRules(LOCALES[lang] ?? lang).select(n) } catch { return n === 1 ? 'one' : 'other' }
}

/** Fill {name} and {name, plural, ...} placeholders. Unknown params become ''. */
export function format(text, params = {}, lang = DEFAULT_LANG) {
  let out = ''
  let i = 0
  while (i < text.length) {
    const open = text.indexOf('{', i)
    if (open < 0) { out += text.slice(i); break }
    out += text.slice(i, open)
    const close = closeOf(text, open)
    if (close < 0) { out += text.slice(open); break }
    const body = text.slice(open + 1, close)
    const m = /^\s*(\w+)\s*,\s*plural\s*,([\s\S]*)$/.exec(body)
    if (m) {
      const n = Number(params[m[1]])
      const forms = parseForms(m[2])
      const form = forms[`=${n}`] ?? forms[pluralCategory(lang, n)] ?? forms.other ?? ''
      out += format(form.replace(/#/g, String(n.toLocaleString(LOCALES[lang]))), params, lang)
    } else {
      const v = params[body.trim()]
      out += v == null ? '' : String(v)
    }
    i = close + 1
  }
  return out
}

const isDev = () => Boolean(import.meta.env?.DEV)

/** Translate `key` into `lang`. */
export function translate(lang, key, params) {
  const text = DICTIONARIES[lang]?.[key] ?? DICTIONARIES[DEFAULT_LANG][key]
  if (text == null) {
    if (isDev()) console.warn(`[i18n] missing key "${key}"`)
    return isDev() ? key : ''
  }
  return format(text, params, DICTIONARIES[lang] ? lang : DEFAULT_LANG)
}

/** A translator bound to one language: t('key', { n: 3 }). */
export const makeT = (lang) => {
  const l = normalizeLang(lang)
  return (key, params) => translate(l, key, params)
}
