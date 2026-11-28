// Verifies word-by-word audio positions for ALL 6,236 verses against quran.com's word-by-word API:
// for every word of every verse (char_type_name 'word', the ayah-end marker excluded) the API's `audio_url` must equal the path
// our code builds (src/lib/wordAudio.js: wordAudioPositions from the stored text_uthmani) for the word at the same index in OUR
// split of the stored text (src/lib/text.js, both fields), and the API's own `position` must equal that index + 1. Our word
// texts are compared with quran.com's text_qpc_hafs / text_uthmani words (informational). A word whose audio_url is null upstream
// is checked from the ids of its neighbours (id difference = number difference) and its clip is probed on the CDN with --probe.
// Run: npm run verify-word-audio [-- --probe --fixture]   (QURAN_API_CACHE=<dir> reuses/records raw responses, one file per URL)
import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { splitQpc } from '../src/lib/qpc.js'
import { splitWordsEx } from '../src/lib/text.js'
import { wordAudioPath, wordAudioPositions } from '../src/lib/wordAudio.js'

// --fixture rewrites src/lib/__fixtures__/wbw-audio-urls.json (the real audio_url of the words of FIXTURE_VERSES, for the unit tests).
const FIXTURE_VERSES = ['1:1', '2:7', '2:26', '2:72', '2:181', '2:20', '7:206', '15:7', '27:20', '32:15', '36:22', '36:52', '37:130', '67:1']
const fixture = {}
const API = 'https://api.quran.com/api/v4'
const root = join(dirname(fileURLToPath(import.meta.url)), '..')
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

let verses = 0
let words = 0
let nullAudio = 0
const nullList = []
const problems = []
const textDiffs = []
for (let s = 1; s <= 114; s++) {
  const stored = JSON.parse(await readFile(join(root, `public/data/surah/${s}.json`), 'utf8')).verses
  const api = []
  for (let page = 1; ; page++) {
    const j = await getJson(`/verses/by_chapter/${s}?language=en&words=true&word_fields=text_uthmani,text_qpc_hafs&fields=verse_key&per_page=50&page=${page}`)
    api.push(...j.verses)
    if (!j.pagination.next_page) break
  }
  if (api.length !== stored.length) { problems.push(`${s}: ${api.length} API verses vs ${stored.length} stored`); continue }
  stored.forEach((row, i) => {
    const key = `${s}:${row.n}`
    const real = api[i].words.filter((w) => w.char_type_name === 'word')
    const ours = { a: splitWordsEx(row.a, 'a').words, q: splitWordsEx(splitQpc(row.q).body, 'q').words }
    if (ours.a.length !== real.length || ours.q.length !== real.length) { problems.push(`${key}: ${real.length} API words vs ${ours.a.length} (a) / ${ours.q.length} (q)`); return }
    if (FIXTURE_VERSES.includes(key)) fixture[key] = real.map((w) => w.audio_url)
    const positions = wordAudioPositions(row.a, key)
    real.forEach((w, k) => {
      words++
      const want = wordAudioPath(s, row.n, positions[k])
      if (!w.audio_url) {
        nullAudio++
        const before = k > 0 && real[k - 1].audio_url ? { id: real[k - 1].id, n: Number(/_(\d+)\.mp3$/.exec(real[k - 1].audio_url)[1]) } : null
        if (!before || positions[k] !== before.n + (w.id - before.id)) problems.push(`${key} word ${k + 1}: audio_url is null and ids do not give ${positions[k]}`)
        else nullList.push(want)
        return
      }
      if (w.audio_url !== want) problems.push(`${key} word ${k + 1}: API ${w.audio_url} vs ours ${want}`)
      if (w.position !== k + 1) problems.push(`${key} word ${k + 1}: API position is ${w.position}`)
      if (w.text_qpc_hafs !== ours.q[k]) textDiffs.push(`${key} q#${k + 1}: ${w.text_qpc_hafs} | ${ours.q[k]}`)
      if (w.text_uthmani !== ours.a[k]) textDiffs.push(`${key} a#${k + 1}: ${w.text_uthmani} | ${ours.a[k]}`)
    })
    verses++
  })
  process.stdout.write(`\rchapter ${s}/114`)
}
console.log(`\nchecked ${verses} verses, ${words} words; null audio_url: ${nullAudio}; word-text differences from quran.com: ${textDiffs.length}`)
if (textDiffs.length) console.log(textDiffs.slice(0, 15).join('\n'))
if (verses !== 6236 || problems.length) {
  console.error(`${problems.length} problems:\n` + problems.slice(0, 40).join('\n'))
  process.exit(1)
}
if (process.argv.includes('--fixture')) {
  await writeFile(join(root, 'src/lib/__fixtures__/wbw-audio-urls.json'), JSON.stringify(fixture, null, 1) + '\n')
  console.log('wrote src/lib/__fixtures__/wbw-audio-urls.json')
}
if (process.argv.includes('--probe')) {
  for (const p of nullList) { const r = await fetch(`https://audio.qurancdn.com/${p}`, { method: 'HEAD' }); console.log(`null-audio word clip ${p}: HTTP ${r.status} ${r.headers.get('content-type')}`) }
}
console.log('ok: every word of 6236/6236 verses: API audio_url == wbw/SSS_AAA_WWW.mp3 built by wordAudioPositions; API position == index + 1')
