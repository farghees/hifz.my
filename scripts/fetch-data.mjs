// Pre-fetches Quran text + translations from the Quran.com v4 API into static JSON.
//   public/data/chapters.json      chapter list (ar / latin / ms / en names, ayah count, place, pages)
//   public/data/surah/{1..114}.json   verses: {n, a, m, e, j, p, h, sj?}
//   public/data/juz.json            juz -> [{s, f, t}] ranges (surah, from ayah, to ayah)
//   public/data/pages.json          page -> [{s, f, t}] ranges
// Sequential requests with a small delay and retries; run: npm run fetch-data
import { mkdir, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const API = 'https://api.quran.com/api/v4'
const MS_ID = 39 // Abdullah Muhammad Basmeih (Malay)
const EN_ID = 20 // Saheeh International (English)
const DELAY_MS = 250
const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const out = join(root, 'public/data')
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

async function getJson(path, tries = 5) {
  for (let i = 1; i <= tries; i++) {
    try {
      const res = await fetch(`${API}${path}`, { headers: { Accept: 'application/json' } })
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      const json = await res.json()
      await sleep(DELAY_MS)
      return json
    } catch (err) {
      if (i === tries) throw new Error(`${path}: ${err.message}`)
      await sleep(800 * i)
    }
  }
}

const ENTITIES = { '&quot;': '"', '&amp;': '&', '&lt;': '<', '&gt;': '>', '&#39;': "'", '&apos;': "'", '&nbsp;': ' ' }
export function cleanTranslation(html = '') {
  return html
    .replace(/<sup[^>]*>.*?<\/sup>/gis, '') // footnote markers (and their numbers)
    .replace(/<[^>]+>/g, '') // any other tag
    .replace(/&(?:quot|amp|lt|gt|apos|nbsp|#39);/g, (m) => ENTITIES[m])
    .replace(/\s+/g, ' ')
    .trim()
}

async function fetchChapterVerses(id) {
  const verses = []
  for (let page = 1; ; page++) {
    const q = `?language=en&translations=${MS_ID},${EN_ID}&fields=text_uthmani,verse_key,juz_number,page_number,hizb_number&per_page=50&page=${page}`
    const json = await getJson(`/verses/by_chapter/${id}${q}`)
    verses.push(...json.verses)
    if (!json.pagination?.next_page) break
  }
  return verses.map((v) => {
    const tr = (rid) => cleanTranslation(v.translations?.find((t) => t.resource_id === rid)?.text)
    const row = { n: v.verse_number, a: v.text_uthmani.trim(), m: tr(MS_ID), e: tr(EN_ID), j: v.juz_number, p: v.page_number, h: v.hizb_number }
    if (v.sajdah_number) row.sj = 1
    return row
  })
}

// Contiguous ranges grouped by a key (juz / page) across the whole mushaf, in reading order.
function buildRanges(all, key) {
  const map = {}
  for (const { s, v } of all) {
    const k = v[key]
    const list = (map[k] ??= [])
    const last = list[list.length - 1]
    if (last && last.s === s && last.t === v.n - 1) last.t = v.n
    else list.push({ s, f: v.n, t: v.n })
  }
  return map
}

async function main() {
  await mkdir(join(out, 'surah'), { recursive: true })
  const [ms, en] = await Promise.all([getJson('/chapters?language=ms'), getJson('/chapters?language=en')])
  const enById = new Map(en.chapters.map((c) => [c.id, c]))
  const chapters = ms.chapters.map((c) => ({
    id: c.id,
    name: c.name_simple,
    ar: c.name_arabic,
    ms: c.translated_name.name,
    en: enById.get(c.id).translated_name.name,
    n: c.verses_count,
    place: c.revelation_place, // makkah | madinah
    pages: c.pages,
    bp: c.bismillah_pre,
  }))
  if (chapters.length !== 114) throw new Error(`expected 114 chapters, got ${chapters.length}`)
  await writeFile(join(out, 'chapters.json'), JSON.stringify(chapters))

  const all = []
  for (const ch of chapters) {
    const verses = await fetchChapterVerses(ch.id)
    if (verses.length !== ch.n) throw new Error(`chapter ${ch.id}: got ${verses.length} verses, expected ${ch.n}`)
    verses.forEach((v) => all.push({ s: ch.id, v }))
    await writeFile(join(out, 'surah', `${ch.id}.json`), JSON.stringify({ id: ch.id, verses }))
    process.stdout.write(`\rchapter ${ch.id}/114 (${verses.length} verses)   `)
  }
  const juz = buildRanges(all, 'j')
  const pages = buildRanges(all, 'p')
  if (all.length !== 6236) throw new Error(`expected 6236 verses, got ${all.length}`)
  if (Object.keys(juz).length !== 30) throw new Error('expected 30 juz')
  if (Object.keys(pages).length !== 604) throw new Error('expected 604 pages')
  await writeFile(join(out, 'juz.json'), JSON.stringify(juz))
  await writeFile(join(out, 'pages.json'), JSON.stringify(pages))
  console.log(`\nok: ${all.length} verses, 114 chapters, 30 juz, 604 pages`)
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main()
