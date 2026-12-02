// Builds the self-hosted, pre-trimmed Bismillah clips (see AUDIO.md "Bismillah before a surah"):
//   public/audio/bismillah/<reciterId>.mp3   one short mp3 per reciter the app offers (gitignored: QDC recitation audio)
//   public/audio/bismillah/manifest.json     which reciters have a clip, its duration and the source window (committed)
// For every QDC reciter: download the chapter-1 file (the same one the player streams), compute { from, to } with the
// player's own bismillahClip() (honouring BISMILLAH_SOURCE_ALIAS), decode + cut by sample (atrim), fade 15 ms in / 30 ms out,
// encode mp3 (libmp3lame, 96 kbps). Reciters whose surah files already open with the Bismillah (Dussary, 97) get no clip.
// Every clip is then checked with ffprobe (codec, duration vs the window) and its last 100 ms is compared to its speech level.
// Needs: ffmpeg + ffprobe on PATH and the network (api.qurancdn.com, download.quranicaudio.com).
//   npm run build-bismillah                 all reciters
//   npm run build-bismillah -- --only 10,7  just these reciter ids (manifest keeps the other entries)
// Transcription check (faster-whisper): scripts/verify-bismillah-clips.py
import { execFile } from 'node:child_process'
import { copyFile, mkdir, mkdtemp, readFile, readdir, rm, stat, unlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { bismillahClip, bismillahSource, fileHasBismillah } from '../src/lib/bismillah.js'
import { CLIPS_DIR, MANIFEST_FILE, clipFilter } from '../src/lib/bismillahClips.js'
import { normalizeTimings } from '../src/lib/timing.js'

const run = promisify(execFile)
const QDC = 'https://api.qurancdn.com/api/qdc/audio'
const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const outDir = join(root, 'public', CLIPS_DIR)
const PROBE_CHAPTERS = [67, 32, 2] // as scripts/probe-bismillah.mjs: where verse 1 starts in the surah files
const BITRATE = '96k'
const TOLERANCE_MS = 80 // mp3 frame padding: the file may be this much longer/shorter than the window
const QUIET_TAIL_DB = 15 // the last 100 ms must be at least this far below the speech level (mean volume): 20 ms of "Al-hamdu" leaking in would put it within ~7 dB

const get = async (url) => {
  const r = await fetch(url)
  if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`)
  return r
}
const audioFile = async (id, ch) => (await (await get(`${QDC}/reciters/${id}/audio_files?chapter=${ch}&segments=true`)).json()).audio_files[0]
const probe = async (file) => {
  const { stdout } = await run('ffprobe', ['-v', 'error', '-select_streams', 'a:0', '-show_entries', 'stream=codec_name,sample_rate,channels,bit_rate,duration', '-of', 'json', file])
  const s = JSON.parse(stdout).streams[0]
  return { codec: s.codec_name, sampleRate: Number(s.sample_rate), channels: Number(s.channels), bitRate: Number(s.bit_rate), durationMs: Math.round(Number(s.duration) * 1000) }
}
/** Mean volume (dB) of [startS, startS+lenS) of a file. */
const meanDb = async (file, startS, lenS) => {
  const { stderr } = await run('ffmpeg', ['-v', 'info', '-ss', String(startS), '-t', String(lenS), '-i', file, '-af', 'volumedetect', '-f', 'null', '-'])
  const m = /mean_volume:\s*(-?[\d.]+|-inf) dB/.exec(stderr)
  return m ? (m[1] === '-inf' ? -120 : Number(m[1])) : null
}

const only = (() => {
  const i = process.argv.indexOf('--only')
  return i > 0 ? new Set(process.argv[i + 1].split(',').map(Number)) : null
})()

const reciters = (await (await get(`${QDC}/reciters?locale=en`)).json()).reciters
const work = await mkdtemp(join(tmpdir(), 'bismillah-'))
await mkdir(outDir, { recursive: true })
let manifest = { version: 1, clips: {} }
try { manifest = JSON.parse(await readFile(join(outDir, MANIFEST_FILE), 'utf8')) } catch {}
const encoded = new Map() // source reciter -> { file, ... } (an alias reuses the encode of the person it borrows from)
const failures = []

for (const r of reciters) {
  if (only && !only.has(r.id)) continue
  const name = `${r.translated_name?.name || r.name}${r.style?.name ? ` · ${r.style.name}` : ''}`
  try {
    const src = bismillahSource(r.id)
    const ch1 = await audioFile(src, 1)
    const clip = bismillahClip(normalizeTimings(ch1.verse_timings))
    if (!clip) throw new Error(`no usable 1:1 in the chapter-1 file of reciter ${src}`)
    // the app skips the clip where the surah files already open with the Bismillah: no clip for those reciters
    const opens = []
    for (const ch of PROBE_CHAPTERS) opens.push(fileHasBismillah(clip, normalizeTimings([(await audioFile(r.id, ch)).verse_timings.find((t) => t.verse_key === `${ch}:1`)].filter(Boolean))))
    if (opens.every(Boolean)) {
      console.log(`skip   ${String(r.id).padStart(3)} ${name}: its surah files already open with the Bismillah`)
      delete manifest.clips[r.id]
      await unlink(join(outDir, `${r.id}.mp3`)).catch(() => {})
      continue
    }
    const target = join(outDir, `${r.id}.mp3`)
    if (!encoded.has(src)) {
      const input = join(work, `ch1-${src}.mp3`)
      await writeFile(input, Buffer.from(await (await get(ch1.audio_url)).arrayBuffer()))
      const { sampleRate } = await probe(input)
      const tmp = join(work, `clip-${src}.mp3`)
      await run('ffmpeg', ['-y', '-v', 'error', '-i', input, '-af', clipFilter({ ...clip, sampleRate }), '-c:a', 'libmp3lame', '-b:a', BITRATE,
        '-map_metadata', '-1', '-id3v2_version', '0', '-fflags', '+bitexact', '-flags:a', '+bitexact', tmp])
      encoded.set(src, { tmp, clip })
    }
    await copyFile(encoded.get(src).tmp, target)

    // ---- verify: ffprobe (codec, duration vs the window), quiet tail vs speech
    const p = await probe(target)
    const want = clip.to - clip.from
    if (p.codec !== 'mp3') throw new Error(`codec ${p.codec}, want mp3`)
    if (Math.abs(p.durationMs - want) > TOLERANCE_MS) throw new Error(`duration ${p.durationMs} ms vs window ${want} ms`)
    const speech = await meanDb(target, 0.1, Math.max(0.3, p.durationMs / 1000 - 0.3))
    const tail = await meanDb(target, Math.max(0, p.durationMs / 1000 - 0.1), 0.1)
    if (speech == null || tail == null || speech - tail < QUIET_TAIL_DB) throw new Error(`last 100 ms not quiet enough: tail ${tail} dB vs speech ${speech} dB`)
    manifest.clips[r.id] = { file: `${r.id}.mp3`, durationMs: p.durationMs, source: { reciterId: src, from: clip.from, to: clip.to } }
    const bytes = (await stat(target)).size
    console.log(`clip   ${String(r.id).padStart(3)} ${name}: ${clip.from}-${clip.to} ms of reciter ${src} -> ${p.durationMs} ms, ${bytes} B, tail ${tail.toFixed(1)} dB vs speech ${speech.toFixed(1)} dB`)
  } catch (e) {
    failures.push(r.id)
    console.error(`FAIL   ${String(r.id).padStart(3)} ${name}: ${e.message}`)
  }
}

// stale clips (a reciter that no longer has one) must not linger, then the manifest (sorted, stable, no timestamps)
if (!only) {
  for (const f of await readdir(outDir)) {
    const m = /^(\d+)\.mp3$/.exec(f)
    if (m && !manifest.clips[m[1]]) await unlink(join(outDir, f))
  }
}
manifest.clips = Object.fromEntries(Object.entries(manifest.clips).sort((a, b) => Number(a[0]) - Number(b[0])))
await writeFile(join(outDir, MANIFEST_FILE), JSON.stringify(manifest, null, 2) + '\n')
await rm(work, { recursive: true, force: true })
console.log(`${Object.keys(manifest.clips).length} clips in the manifest${failures.length ? `, ${failures.length} FAILED (${failures.join(', ')})` : ''}`)
process.exit(failures.length ? 1 : 0)
