// Maps tajweed ranges from the text quran.com colours (text_uthmani_tajweed) onto the text the reader shows (a = text_uthmani,
// q = text_qpc_hafs body). Used by scripts/fetch-tajweed.mjs only (never bundled into the app).
//
// The three texts spell the same verse but not with the same characters: the tajweed text is written for quran.com's own
// tajweed font (U+0672 where the others have the dagger alif U+0670, alef-maksura for yeh, U+0652 for the sukun U+06E1 that
// text_qpc_hafs uses, ZWNJ here and there, ...). So the ranges cannot be copied by offset. Method:
//   1. split each text into BASE letters, MARKS (combining signs, tatoweel, ZWNJ/ZWJ and the tajweed font's carrier letters,
//      which attach to the base letter before them) and spaces;
//   2. align the two base-letter sequences (Needleman-Wunsch over letters folded to equivalence classes: أ إ ٱ آ = ا, ى = ي, ...);
//   3. map every range boundary: a boundary before a base letter goes to that letter's counterpart; a boundary inside a letter's
//      marks goes to the same-numbered mark of the counterpart (clamped to the marks it has).
// verifyRanges() then checks that each mapped range colours the same base letters as the source range, so a mis-mapping can
// not slip through (the generator fails instead).

import { encodeRanges, parseTajweed, tokensToRanges } from './tajweed.js'

const MARK = /\p{M}/u
const SPACE = /\s/u
// carrier letters of the tajweed font that are not letters of the displayed text: they ride on the previous base letter
const CARRIERS = new Set(['ٲ', 'ـ', String.fromCharCode(0x200c), String.fromCharCode(0x200d)]) // ٲ (wavy-hamza alef), tatweel, ZWNJ, ZWJ

/** Letters that count as the same base letter across the three spellings. */
const FOLD = {
  'أ': 'ا', 'إ': 'ا', 'آ': 'ا', 'ٱ': 'ا', // أ إ آ ٱ -> ا
  'ى': 'ي', 'ی': 'ي', 'ئ': 'ي', 'ٮ': 'ي', // ى ی ئ ٮ -> ي (ٮ is the tajweed font's dotless yeh)
  'ؤ': 'و', // ؤ -> و
}
const fold = (c) => FOLD[c] ?? c

const kindOf = (c) => (SPACE.test(c) ? 's' : MARK.test(c) || CARRIERS.has(c) ? 'm' : 'b')

/** { kinds, bases } of a text: kinds[i] in 'b' | 'm' | 's'; bases = indexes of the base letters. */
function scan(text) {
  const kinds = []
  const bases = []
  for (let i = 0; i < text.length; i++) {
    const k = kindOf(text[i])
    kinds.push(k)
    if (k === 'b') bases.push(i)
  }
  return { kinds, bases }
}

/** Needleman-Wunsch over two folded base-letter strings; returns map[k] = index in b aligned with a[k], or -1. */
function alignBases(a, b) {
  const n = a.length
  const m = b.length
  if (n === m && a.every((c, i) => c === b[i])) return a.map((_, i) => i)
  const GAP = 1
  const SUB = 2
  const w = m + 1
  const cost = new Int32Array((n + 1) * w)
  for (let i = 1; i <= n; i++) cost[i * w] = i * GAP
  for (let j = 1; j <= m; j++) cost[j] = j * GAP
  for (let i = 1; i <= n; i++) {
    for (let j = 1; j <= m; j++) {
      const diag = cost[(i - 1) * w + j - 1] + (a[i - 1] === b[j - 1] ? 0 : SUB)
      const up = cost[(i - 1) * w + j] + GAP
      const left = cost[i * w + j - 1] + GAP
      cost[i * w + j] = Math.min(diag, up, left)
    }
  }
  const map = new Array(n).fill(-1)
  let i = n
  let j = m
  while (i > 0 && j > 0) {
    const here = cost[i * w + j]
    if (a[i - 1] === b[j - 1] && here === cost[(i - 1) * w + j - 1]) { map[i - 1] = j - 1; i--; j-- } else if (here === cost[(i - 1) * w + j] + GAP) i--
    else if (here === cost[i * w + j - 1] + GAP) j--
    else { i--; j-- } // substitution: leave unmapped
  }
  return map
}

/**
 * Returns { boundary, unmatched }: boundary(p) maps an offset in `src` (0..src.length) to the matching offset in `dst`;
 * `unmatched` lists the base letters of src / dst with no counterpart (both empty when the two texts have the same letters).
 */
export function makeBoundaryMap(src, dst) {
  const A = scan(src)
  const B = scan(dst)
  const map = alignBases(A.bases.map((i) => fold(src[i])), B.bases.map((i) => fold(dst[i])))
  const matchedDst = new Set(map.filter((j) => j >= 0))
  // base letters one text has and the other lacks, as { src: [...], dst: [...] } (folded letters)
  const unmatched = {
    src: map.flatMap((j, k) => (j < 0 ? [fold(src[A.bases[k]])] : [])),
    dst: B.bases.flatMap((at, j) => (matchedDst.has(j) ? [] : [fold(dst[at])])),
  }
  // marks that follow each dst base letter directly
  const marksAfter = B.bases.map((at) => { let c = 0; while (B.kinds[at + 1 + c] === 'm') c++; return c })
  const baseOrder = new Array(src.length).fill(-1) // src index -> index of the owning base letter (last base at or before i)
  const markOrd = new Array(src.length).fill(0) // number of marks between that base letter and i
  let owner = -1
  let ord = 0
  for (let i = 0; i < src.length; i++) {
    if (A.kinds[i] === 'b') { owner++; ord = 0 } else if (A.kinds[i] === 'm') ord++
    else ord = Infinity // a space ends the cluster
    baseOrder[i] = owner
    markOrd[i] = ord
  }
  const nextAligned = (k) => { for (let x = k; x < map.length; x++) if (map[x] >= 0) return map[x]; return -1 }
  const prevAligned = (k) => { for (let x = k; x >= 0; x--) if (map[x] >= 0) return map[x]; return -1 }
  const endOfCluster = (j) => B.bases[j] + 1 + marksAfter[j]
  let floor = 0
  const boundary = (p) => {
    let q
    if (p <= 0) q = 0
    else if (p >= src.length) q = dst.length
    else if (A.kinds[p] === 'b') {
      const j = nextAligned(baseOrder[p])
      q = j >= 0 ? B.bases[j] : dst.length
    } else {
      const k = baseOrder[p]
      if (k < 0) q = 0
      else if (A.kinds[p] === 'm' && map[k] >= 0) q = B.bases[map[k]] + 1 + Math.min(markOrd[p] - 1, marksAfter[map[k]])
      else { const j = prevAligned(k); q = j >= 0 ? endOfCluster(j) : 0 }
    }
    floor = Math.max(floor, q)
    return floor
  }
  return { boundary, unmatched }
}

/**
 * ranges: [[start, end, code]] over `src` -> the same over `dst` (empty ranges dropped, neighbours of one rule merged).
 * `from[i]` lists the source ranges merged into out range i (verifyRanges uses it).
 */
export function mapRanges(src, dst, ranges) {
  const { boundary, unmatched } = makeBoundaryMap(src, dst)
  const out = []
  const from = []
  ranges.forEach(([s, e, code], idx) => {
    const a = boundary(s)
    const b = boundary(e)
    if (b <= a) return
    const last = out[out.length - 1]
    if (last && last[1] === a && last[2] === code) { last[1] = b; from[from.length - 1].push(idx) } else { out.push([a, b, code]); from.push([idx]) }
  })
  return { ranges: out, from, unmatched }
}

const baseLetters = (text, s, e) => scan(text.slice(s, e)).bases.map((i) => fold(text[s + i])).join('')

/**
 * Check a mapping (the result of mapRanges): ranges ordered and inside dst, and every mapped range colours the same base
 * letters as the source ranges it came from (letters folded as in the alignment). A source range with no base letter of its
 * own (tatweel / dagger alif only) may stand for one yeh that the displayed text spells out (مِيكَىٰلَ). Returns problem strings.
 */
export function verifyRanges(src, srcRanges, dst, mapped) {
  const problems = []
  let at = 0
  mapped.ranges.forEach(([s, e, c], i) => {
    if (s < at || e <= s || e > dst.length) problems.push(`range ${s}-${e} out of order or outside the text`)
    at = e
    const want = mapped.from[i].map((k) => baseLetters(src, srcRanges[k][0], srcRanges[k][1])).join('')
    const got = baseLetters(dst, s, e)
    const standIn = want === '' && got === '\u064a'
    const absent = got === '' && [...want].every((l) => mapped.unmatched.src.includes(l)) // it coloured a letter the displayed text lacks
    if (want !== got && !standIn && !absent) problems.push(`range ${i} (rule ${c}): ${want || '-'} -> ${got || '-'}`)
  })
  const kept = new Set(mapped.from.flat())
  srcRanges.forEach(([s, e], k) => {
    const letters = baseLetters(src, s, e)
    // a dropped range is fine only when every letter it coloured is one the displayed text does not have at all
    if (!kept.has(k) && letters && ![...letters].every((c) => mapped.unmatched.src.includes(c))) problems.push(`source range ${k} lost (it colours ${letters})`)
  })
  return problems
}

// Known defects of the upstream data, fixed by exact substitution (the run fails if one stops applying: re-check upstream).
// 32:3 ships "...ٱفْتَرَ>ٮٰ</tajweed>هُ": the opening tag of the span around ٮٰ is missing.
export const UPSTREAM_FIXES = { '32:3': [['>ٮٰ</tajweed>', 'ٮٰ']] }
// Letters the three spellings legitimately do not share (folded letters): tajweed text writes a yeh as tatweel + dagger alif
// (مِيكَىٰلَ), omits the separate hamza of 2:72 in text_qpc_hafs, and has a small waw at 17:7 that text_qpc_hafs lacks.
const EXPECTED_UNMATCHED = { src: new Set(['ۥ']), dst: new Set(['ي', 'ء']) }

/** One verse: quran.com tajweed HTML + our two stored texts -> { a, q } encoded ranges (throws on any mismatch). */
export function buildVerse(key, html, texts) {
  let fixed = html
  for (const [from, to] of UPSTREAM_FIXES[key] ?? []) {
    if (!fixed.includes(from)) throw new Error(`${key}: upstream fix no longer applies`)
    fixed = fixed.replace(from, to)
  }
  const { tokens } = parseTajweed(fixed)
  const { text, ranges } = tokensToRanges(tokens)
  const src = text.trimEnd()
  const row = {}
  for (const [field, dst] of Object.entries(texts)) {
    const mapped = mapRanges(src, dst, ranges)
    const problems = verifyRanges(src, ranges, dst, mapped)
    for (const side of ['src', 'dst']) {
      for (const c of mapped.unmatched[side]) if (!EXPECTED_UNMATCHED[side].has(c)) problems.push(`${side}-only letter U+${c.codePointAt(0).toString(16)} (${field})`)
    }
    if (problems.length) throw new Error(`${key} [${field}]: ${problems.slice(0, 3).join('; ')}`)
    row[field] = encodeRanges(mapped.ranges)
  }
  return row
}

