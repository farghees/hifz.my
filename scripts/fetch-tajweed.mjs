// Generates the colour-coded tajweed data: public/data/tajweed/{1..114}.json
//   { id, v: [[a, q], ...] }   one entry per verse, in verse order
//     a = rule ranges over the stored `a` (text_uthmani, shown in Amiri Quran)
//     q = rule ranges over the BODY of the stored `q` (text_qpc_hafs without the ayah-end tail, shown in KFGQPC UthmanicHafs)
//     each is a flat list [gap, length, rule, gap, length, rule, ...] (see encodeRanges in src/lib/tajweed.js; rule = index in TAJWEED_RULES)
// Source: quran.com /quran/verses/uthmani_tajweed (text_uthmani_tajweed, HTML). The HTML is parsed into tokens by the strict
// parser in src/lib/tajweed.js and mapped onto our own text by src/lib/tajweedAlign.js - no markup and no extra text is shipped.
// Every verse is verified (same letters coloured) and the run fails otherwise.
// Run: npm run fetch-tajweed   (QURAN_API_CACHE=<dir> reuses/records raw responses, one file per URL)
import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { splitQpc } from '../src/lib/qpc.js'
import { buildVerse } from '../src/lib/tajweedAlign.js'

const API = 'https://api.quran.com/api/v4'
const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const out = join(root, 'public/data/tajweed')
const cacheDir = process.env.QURAN_API_CACHE
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

async function getJson(path) {
  const url = `${API}${path}`
  const file = cacheDir && join(cacheDir, createHash('sha1').update(url).digest('hex').slice(0, 16) + '.json')
  if (file) { try { return JSON.parse(await readFile(file, 'utf8')).json } catch { /* not cached */ } }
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

async function main() {
  await mkdir(out, { recursive: true })
  let verses = 0
  let spans = 0
  for (let s = 1; s <= 114; s++) {
    const file = JSON.parse(await readFile(join(root, `public/data/surah/${s}.json`), 'utf8'))
    const api = (await getJson(`/quran/verses/uthmani_tajweed?chapter_number=${s}`)).verses
    if (api.length !== file.verses.length) throw new Error(`${s}: API has ${api.length} verses, file has ${file.verses.length}`)
    const v = file.verses.map((row, i) => {
      const key = `${s}:${row.n}`
      if (api[i].verse_key !== key) throw new Error(`${key}: API verse order differs (${api[i].verse_key})`)
      const r = buildVerse(key, api[i].text_uthmani_tajweed, { a: row.a, q: splitQpc(row.q).body })
      spans += r.q.length / 3
      verses++
      return [r.a, r.q]
    })
    await writeFile(join(out, `${s}.json`), JSON.stringify({ id: s, v }))
    process.stdout.write(`\rchapter ${s}/114   `)
  }
  if (verses !== 6236) throw new Error(`expected 6236 verses, got ${verses}`)
  console.log(`\nok: tajweed ranges for ${verses} verses (${spans} coloured runs in q) -> public/data/tajweed/`)
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main()
