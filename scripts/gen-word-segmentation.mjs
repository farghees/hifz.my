// Generates the quran.com word-segmentation reference from its word-by-word API, for BOTH stored Arabic fields:
//   a = text_uthmani (Amiri Quran / copy), q = text_qpc_hafs (KFGQPC UthmanicHafs, the quran.com default text style)
//   src/lib/joinedWords.js                      letter-bearing pairs written with a space but counted as ONE word
//                                               (JOINED_WORDS for `a`, JOINED_WORDS_QPC for `q`) and, for `q` only, tokens that
//                                               FUSE several quran.com words without a space (FUSED_WORDS_QPC: 15:7 لَّوۡمَا = لَّوۡ + مَا)
//   src/lib/__fixtures__/quran-word-counts.json  per-surah arrays of per-verse word counts (test fixture)
// Run: npm run gen-word-segmentation   (QURAN_API_CACHE=<dir> reuses/records raw responses, one file per URL)
import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { foldMarks } from '../src/lib/wordFold.js'
import { splitQpc } from '../src/lib/qpc.js'

const API = 'https://api.quran.com/api/v4'
const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const cacheDir = process.env.QURAN_API_CACHE
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

async function getJson(path) {
  const url = `${API}${path}`
  const file = cacheDir && join(cacheDir, createHash('sha1').update(url).digest('hex').slice(0, 16) + '.json')
  if (file) { try { return JSON.parse(await readFile(file, 'utf8')).json } catch {} }
  for (let i = 1; i <= 6; i++) {
    try {
      const res = await fetch(url, { headers: { Accept: 'application/json' } })
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      const json = await res.json()
      if (file) { await mkdir(cacheDir, { recursive: true }); await writeFile(file, JSON.stringify({ url, json })) }
      await sleep(250)
      return json
    } catch (err) {
      if (i === 6) throw new Error(`${path}: ${err.message}`)
      await sleep(900 * i)
    }
  }
}

const FIELDS = [{ key: 'a', api: 'text_uthmani' }, { key: 'q', api: 'text_qpc_hafs' }]
const counts = {}
const joined = { a: new Set(), q: new Set() }
const skipped = []
const stored = {}
const apiQ = {} // per verse: quran.com's text_qpc_hafs word texts, in order
for (let s = 1; s <= 114; s++) {
  const verseText = { a: {}, q: {} }
  for (const v of JSON.parse(await readFile(join(root, `public/data/surah/${s}.json`), 'utf8')).verses) {
    verseText.a[v.n] = v.a
    verseText.q[v.n] = splitQpc(v.q).body // the trailing NBSP + verse number is the ayah-end medallion, not a word
  }
  counts[s] = []
  stored[s] = verseText
  apiQ[s] = {}
  for (let page = 1; ; page++) {
    const j = await getJson(`/verses/by_chapter/${s}?language=en&words=true&word_fields=text_uthmani,text_qpc_hafs&fields=verse_key&per_page=50&page=${page}`)
    for (const v of j.verses) {
      const n = Number(v.verse_key.split(':')[1])
      const words = v.words.filter((w) => w.char_type_name === 'word')
      counts[s][n - 1] = words.length
      apiQ[s][n] = words.map((w) => w.text_qpc_hafs)
      for (const w of words) {
        for (const { key, api } of FIELDS) {
          const parts = foldMarks(w[api])
          if (parts.length < 2) continue
          const phrase = parts.join(' ')
          // quran.com's text sometimes carries a stray space INSIDE a word (e.g. 5:52 "دَآئِرَ ةٌۭ"); our stored text does
          // not, so only a phrase that exists verbatim in our verse is a real spaced pair. Final verification below catches misses.
          if (verseText[key][n].includes(phrase)) joined[key].add(phrase)
          else skipped.push(`${key} ${s}:${n} "${phrase}"`)
        }
      }
    }
    if (!j.pagination.next_page) break
  }
  if (counts[s].length !== Object.keys(verseText.a).length || counts[s].some((c) => !c)) throw new Error(`surah ${s}: verse count mismatch`)
}

const lists = { a: [...joined.a].sort(), q: [...joined.q].sort() }

// text_qpc_hafs fuses a few quran.com word pairs into one token with no space. Find them by aligning our tokens with
// quran.com's word list: a token that equals the concatenation of 2+ consecutive quran.com words is a fused token.
const fused = {}
const unaligned = []
for (const s of Object.keys(counts)) for (const [n, text] of Object.entries(stored[s].q)) {
  const tokens = []
  for (const word of foldMarks(text)) {
    const prev = tokens[tokens.length - 1]
    if (prev !== undefined && joined.q.has(`${prev} ${word}`)) tokens[tokens.length - 1] = `${prev} ${word}`
    else tokens.push(word)
  }
  if (tokens.length === counts[s][n - 1]) continue
  const api = apiQ[s][n]
  let j = 0
  const found = []
  for (const t of tokens) {
    let acc = ''
    const parts = []
    while (j < api.length && acc.length < t.length) { acc += api[j]; parts.push(api[j]); j++ }
    if (acc !== t) { found.length = 0; unaligned.push(`${s}:${n} token "${t}" vs quran.com "${acc}"`); break }
    if (parts.length > 1) found.push([t, parts])
  }
  for (const [t, parts] of found) {
    if (fused[t] && fused[t].join('|') !== parts.join('|')) throw new Error(`fused token ${t} splits two ways`)
    fused[t] = parts
  }
}
if (unaligned.length) { console.error('could not align with quran.com words:', unaligned); process.exit(1) }
await writeFile(
  join(root, 'src/lib/joinedWords.js'),
  `// GENERATED by scripts/gen-word-segmentation.mjs from the quran.com word-by-word API - do not edit.\n// Letter-bearing word pairs that are written with a space but counted as ONE word by quran.com.\n// JOINED_WORDS: text_uthmani (field a). JOINED_WORDS_QPC: text_qpc_hafs (field q).\nexport const JOINED_WORDS = ${JSON.stringify(lists.a, null, 2)}\nexport const JOINED_WORDS_QPC = ${JSON.stringify(lists.q, null, 2)}\n// text_qpc_hafs tokens that fuse several quran.com words with no space: token -> its words.\nexport const FUSED_WORDS_QPC = ${JSON.stringify(fused, null, 2)}\n`,
)
await mkdir(join(root, 'src/lib/__fixtures__'), { recursive: true })
await writeFile(join(root, 'src/lib/__fixtures__/quran-word-counts.json'), JSON.stringify(counts) + '\n')
// verify: with the tables just written, our segmentation must equal quran.com's on every verse, for both fields
const { splitWordsEx } = await import('../src/lib/text.js')
let bad = 0
for (const s of Object.keys(counts)) for (const { key } of FIELDS) for (const [n, text] of Object.entries(stored[s][key])) {
  const { words, glue } = splitWordsEx(text, key)
  const rejoined = words.reduce((acc, w, i) => (i === 0 ? w : acc + (glue[i] ? '' : ' ') + w), '')
  if (words.length !== counts[s][n - 1] || rejoined !== text) { bad++; console.error(`MISMATCH [${key}] ${s}:${n} ours=${words.length} quran.com=${counts[s][n - 1]}`) }
}
if (skipped.length) console.log('ignored quran.com-text spaces not present in our text:', skipped)
if (bad) { console.error(`${bad} verses still differ`); process.exit(1) }
console.log(`${Object.values(counts).flat().length} verses x 2 fields; joined phrases a=${lists.a.length} q=${lists.q.length}; fused q tokens:`, fused)
