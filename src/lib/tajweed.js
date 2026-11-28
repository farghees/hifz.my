// Colour-coded tajweed (tajwid berwarna).
//
// Source: quran.com `text_uthmani_tajweed`, e.g.  بِسْمِ <tajweed class=ham_wasl>ٱ</tajweed>للَّهِ ... <span class=end>١</span>
// That string is HTML and is NEVER put into the page. scripts/fetch-tajweed.mjs parses it with parseTajweed() below into
// tokens (class + text), aligns the tokens onto the text the reader actually shows (the stored `a` / `q` fields) and ships
// only { start, length, rule } ranges (public/data/tajweed/{surah}.json). The reader slices its own text with those ranges
// and renders plain React elements (<span class="tj tj-3">), so no API markup ever reaches the DOM.

/**
 * The rules, in the order their numeric codes are baked into public/data/tajweed/*.json.
 * APPEND ONLY: re-ordering or removing an entry would silently recolour every verse (a unit test pins the order).
 * `key` is quran.com's class name (sic: "qalaqah", "ikhafa"). `group` only drives the legend layout.
 */
export const TAJWEED_RULES = [
  { key: 'ham_wasl', label: 'Hamzah wasl', hint: 'Alif sambungan: tidak disebut jika bersambung dengan perkataan sebelumnya', group: 'silent' },
  { key: 'laam_shamsiyah', label: 'Lam syamsiah', hint: 'Lam ta’rif yang tidak dibaca; huruf selepasnya digandakan', group: 'silent' },
  { key: 'slnt', label: 'Huruf tidak dibaca', hint: 'Ditulis tetapi tidak disebut', group: 'silent' },
  { key: 'madda_normal', label: 'Mad asli', hint: 'Mad thabi’i: panjang 2 harakat', group: 'mad' },
  { key: 'madda_permissible', label: 'Mad jaiz', hint: 'Mad jaiz munfasil / ’arid: 2, 4 atau 6 harakat', group: 'mad' },
  { key: 'madda_obligatory', label: 'Mad wajib muttasil', hint: 'Mad bertemu hamzah dalam satu perkataan: 4–5 harakat', group: 'mad' },
  { key: 'madda_necessary', label: 'Mad lazim', hint: 'Mad bertemu huruf bersabdu atau sukun asli: 6 harakat', group: 'mad' },
  { key: 'qalaqah', label: 'Qalqalah', hint: 'Bunyi memantul pada ق ط ب ج د yang sukun', group: 'other' },
  { key: 'ikhafa', label: 'Ikhfa’', hint: 'Nun sakinah / tanwin disamarkan dengan dengung', group: 'nun' },
  { key: 'ikhafa_shafawi', label: 'Ikhfa’ syafawi', hint: 'Mim sakinah bertemu ba, disamarkan dengan dengung', group: 'mim' },
  { key: 'idgham_ghunnah', label: 'Idgham bighunnah', hint: 'Nun sakinah / tanwin dimasukkan ke ي ن م و dengan dengung', group: 'nun' },
  { key: 'idgham_wo_ghunnah', label: 'Idgham bilaghunnah', hint: 'Nun sakinah / tanwin dimasukkan ke ل ر tanpa dengung', group: 'nun' },
  { key: 'idgham_shafawi', label: 'Idgham syafawi', hint: 'Mim sakinah bertemu mim, dimasukkan dengan dengung', group: 'mim' },
  { key: 'idgham_mutajanisayn', label: 'Idgham mutajanisain', hint: 'Dua huruf sama makhraj, berlainan sifat, bertemu', group: 'other' },
  { key: 'idgham_mutaqaribayn', label: 'Idgham mutaqaribain', hint: 'Dua huruf hampir sama makhraj / sifat bertemu', group: 'other' },
  { key: 'iqlab', label: 'Iqlab', hint: 'Nun sakinah / tanwin bertemu ba ditukar menjadi mim dengan dengung', group: 'nun' },
  { key: 'ghunnah', label: 'Ghunnah', hint: 'Dengung pada nun / mim bersabdu: 2 harakat', group: 'other' },
]

export const TAJWEED_KEYS = TAJWEED_RULES.map((r) => r.key)
const CODE_OF = new Map(TAJWEED_KEYS.map((k, i) => [k, i]))
export const ruleCode = (key) => CODE_OF.get(key)

const KNOWN = new Set(TAJWEED_KEYS)
// Strict tokenizer: exactly four shapes are accepted (open tag, close tag, ayah-end span, text). Anything else (another tag,
// an attribute, an entity, a stray `<` or `&`) throws, so unexpected markup can never be carried into the data silently.
const TOKEN = /<tajweed class=([a-z_]+)>|<\/tajweed>|<span class=end>([^<>&]*)<\/span>|([^<>&]+)/y

/**
 * Parse quran.com `text_uthmani_tajweed` into tokens.
 * Returns { tokens: [{ rule: key|null, text }], end } - `end` is the ayah-end number text (the reader draws its own medallion).
 * quran.com nests a few rules (a silent alef inside a mad, 33 verses): text takes the INNERMOST rule it sits in.
 */
export function parseTajweed(html = '') {
  const tokens = []
  const stack = []
  let end = ''
  let pos = 0
  while (pos < html.length) {
    TOKEN.lastIndex = pos
    const m = TOKEN.exec(html)
    if (!m) throw new Error(`unexpected markup at ${pos}: ${JSON.stringify(html.slice(pos, pos + 40))}`)
    pos = TOKEN.lastIndex
    if (m[1] !== undefined) {
      if (!KNOWN.has(m[1])) throw new Error(`unknown tajweed class "${m[1]}"`)
      stack.push(m[1])
    } else if (m[0] === '</tajweed>') {
      if (!stack.length) throw new Error('unbalanced </tajweed>')
      stack.pop()
    } else if (m[2] !== undefined) end = m[2]
    else tokens.push({ rule: stack[stack.length - 1] ?? null, text: m[3] })
  }
  if (stack.length) throw new Error('unclosed <tajweed>')
  return { tokens, end }
}

/** Tokens -> { text, ranges: [[start, end, code]] } (adjacent ranges of the same rule merged; end-exclusive, UTF-16 offsets). */
export function tokensToRanges(tokens) {
  let text = ''
  const ranges = []
  for (const { rule, text: t } of tokens) {
    if (rule !== null) {
      const code = CODE_OF.get(rule)
      const last = ranges[ranges.length - 1]
      if (last && last[1] === text.length && last[2] === code) last[1] += t.length
      else ranges.push([text.length, text.length + t.length, code])
    }
    text += t
  }
  return { text, ranges }
}

/**
 * Compact wire format of a verse's ranges: a flat number list [gap, length, code, gap, length, code, ...] where gap is the
 * distance from the end of the previous range (or the start of the text) to the start of this one.
 */
export function encodeRanges(ranges) {
  const out = []
  let at = 0
  for (const [s, e, c] of ranges) { out.push(s - at, e - s, c); at = e }
  return out
}

export function decodeRanges(flat = []) {
  const out = []
  let at = 0
  for (let i = 0; i + 2 < flat.length; i += 3) {
    const s = at + flat[i]
    const e = s + flat[i + 1]
    out.push([s, e, flat[i + 2]])
    at = e
  }
  return out
}

/**
 * Start offset of every word inside the text the words came from (text.slice(start[i], start[i] + words[i].length) === words[i]).
 * words / glue are splitWordsEx(text, field): words are joined by one space, except a `glue[i]` word which follows with none.
 */
export function wordStarts(words, glue) {
  const starts = []
  let at = 0
  words.forEach((w, i) => {
    if (i > 0 && !glue[i]) at += 1
    starts.push(at)
    at += w.length
  })
  return starts
}

/**
 * Split text.slice(from, to) into pieces by the rule ranges: [{ text, code }] with code = null for text no rule covers.
 * `ranges` come from decodeRanges (sorted, non-overlapping).
 */
export function sliceByRanges(text, from, to, ranges) {
  const out = []
  let at = from
  for (const [s, e, code] of ranges) {
    if (e <= at) continue
    if (s >= to) break
    const a = Math.max(s, at)
    const b = Math.min(e, to)
    if (a > at) out.push({ text: text.slice(at, a), code: null })
    out.push({ text: text.slice(a, b), code })
    at = b
  }
  if (at < to) out.push({ text: text.slice(at, to), code: null })
  return out
}
