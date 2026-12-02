// Probes the QDC chapter audio of every reciter to learn whether the chapter files contain the Bismillah, and writes
// the fixture the unit tests decide from: src/lib/__fixtures__/bismillah-probe.json
//   per reciter: verse 1 of chapter 1 (the reciter's own Bismillah: its timing window) and verse 2 (ch1v2: where the next ayah opens) and verse 1 of chapters 67, 32, 2
//   (where verse 1 STARTS in the file: a start well after 0 means a preamble, i.e. the Bismillah is in the file).
// Run: npm run probe-bismillah   (real network; ~15 s)
import { writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const QDC = 'https://api.qurancdn.com/api/qdc/audio'
const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const CHAPTERS = [67, 32, 2]
const get = async (url) => { const r = await fetch(url); if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`); return r.json() }
const verse1 = async (id, ch) => {
  const f = (await get(`${QDC}/reciters/${id}/audio_files?chapter=${ch}&segments=true`)).audio_files[0]
  return { url: f.audio_url, verse1: f.verse_timings.find((t) => t.verse_key === `${ch}:1`) }
}
// verse 2 of chapter 1 (where the reciter's next ayah opens: the Bismillah clip must stop well before it)
const ch1verse2 = async (id) => (await get(`${QDC}/reciters/${id}/audio_files?chapter=1&segments=true`)).audio_files[0].verse_timings.find((t) => t.verse_key === '1:2') ?? null
const reciters = (await get(`${QDC}/reciters?locale=en`)).reciters
const out = []
for (const r of reciters) {
  const row = { id: r.id, name: r.translated_name?.name || r.name, style: r.style?.name ?? '', ch1: await verse1(r.id, 1), ch1v2: await ch1verse2(r.id), surahs: {} }
  for (const ch of CHAPTERS) row.surahs[ch] = await verse1(r.id, ch)
  out.push(row)
  console.log('probed', r.id, row.name, row.style)
}
await writeFile(join(root, 'src/lib/__fixtures__/bismillah-probe.json'), JSON.stringify(out, null, 1) + '\n')
console.log(`wrote ${out.length} reciters`)
