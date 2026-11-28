// Verifies the stored Arabic against api.quran.com for ALL 6,236 verses, through endpoints different from the ones
// fetch-data.mjs uses (/quran/verses/uthmani and /quran/verses/qpc_hafs, one call per chapter):
//   a == text_uthmani (trimmed)      q == text_qpc_hafs (byte-identical, verbatim)
// and checks that q's tail is exactly one separator (NBSP; the API itself has a plain space at 2:72) + the Arabic-Indic
// verse number (the font draws that as the ayah medallion).
// Run: npm run verify-data
import { readFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const API = 'https://api.quran.com/api/v4'
const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const AR = '٠١٢٣٤٥٦٧٨٩'
const arDigits = (n) => String(n).replace(/\d/g, (d) => AR[d])

async function getJson(path) {
  for (let i = 1; i <= 6; i++) {
    try {
      const res = await fetch(`${API}${path}`, { headers: { Accept: 'application/json' } })
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      const json = await res.json()
      await sleep(200)
      return json
    } catch (err) {
      if (i === 6) throw new Error(`${path}: ${err.message}`)
      await sleep(800 * i)
    }
  }
}

let checked = 0
const problems = []
for (let s = 1; s <= 114; s++) {
  const file = JSON.parse(await readFile(join(root, `public/data/surah/${s}.json`), 'utf8'))
  const [uth, qpc] = await Promise.all([
    getJson(`/quran/verses/uthmani?chapter_number=${s}`),
    getJson(`/quran/verses/qpc_hafs?chapter_number=${s}`),
  ])
  if (uth.verses.length !== file.verses.length || qpc.verses.length !== file.verses.length) {
    problems.push(`${s}: verse count file=${file.verses.length} uthmani=${uth.verses.length} qpc=${qpc.verses.length}`)
    continue
  }
  file.verses.forEach((v, i) => {
    const key = `${s}:${v.n}`
    if (uth.verses[i].verse_key !== key || qpc.verses[i].verse_key !== key) problems.push(`${key}: verse order differs`)
    if (v.a !== uth.verses[i].text_uthmani.trim()) problems.push(`${key}: a != API text_uthmani`)
    if (v.q !== qpc.verses[i].text_qpc_hafs) problems.push(`${key}: q != API text_qpc_hafs`)
    const tail = /([\u00a0 ])([\u0660-\u0669]+)$/.exec(v.q)
    if (!tail || tail[2] !== arDigits(v.n) || /[\s\u0660-\u0669]$/.test(v.q.slice(0, tail.index))) problems.push(`${key}: q does not end with <NBSP or space> + ${arDigits(v.n)}`)
    checked++
  })
  process.stdout.write(`\rchapter ${s}/114`)
}
console.log(`\nchecked ${checked} verses`)
if (checked !== 6236 || problems.length) {
  console.error(`${problems.length} problems:\n` + problems.slice(0, 40).join('\n'))
  process.exit(1)
}
console.log('ok: a and q identical to api.quran.com for 6236/6236 verses; every q ends with a separator + the verse number')
