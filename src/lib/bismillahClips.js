// Self-hosted, pre-trimmed Bismillah clips: public/audio/bismillah/<reciterId>.mp3 plus a manifest.json that lists which
// reciters have one (written by `npm run build-bismillah`, see AUDIO.md). The mp3s are NOT in the public repo (they are QDC
// recitation audio); without a clip the player falls back to the timed cut from the reciter's chapter-1 file (lib/bismillah.js).
// Pure helpers + a tiny cached manifest loader; the playback wiring is in hooks/usePlayer.jsx.

export const CLIPS_DIR = 'audio/bismillah'
export const MANIFEST_FILE = 'manifest.json'
export const FADE_IN_MS = 15 // a click-free start
export const FADE_OUT_MS = 30 // ...and end: the clip ends on silence, never mid-sound

const FILE_RE = /^\d+\.mp3$/
const MIN_DURATION_MS = 300
const MAX_DURATION_MS = 60_000

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)

/**
 * { version: 1, clips: { "10": { file: "10.mp3", durationMs, source: { reciterId, from, to } } } }
 * -> { 10: { file, durationMs, from, to } }. A malformed entry is dropped (the reciter then uses the timed cut);
 * anything that is not a manifest at all (e.g. the SPA fallback's HTML) is an empty manifest.
 */
export function parseManifest(json) {
  const out = {}
  if (!isObj(json) || !isObj(json.clips)) return out
  for (const [key, e] of Object.entries(json.clips)) {
    const id = Number(key)
    if (!Number.isInteger(id) || id <= 0 || String(id) !== key || !isObj(e) || !isObj(e.source)) continue
    const { file, durationMs } = e
    const { from, to } = e.source
    if (typeof file !== 'string' || !FILE_RE.test(file)) continue
    if (![durationMs, from, to].every((n) => typeof n === 'number' && Number.isFinite(n))) continue
    if (durationMs < MIN_DURATION_MS || durationMs > MAX_DURATION_MS || from < 0 || to <= from) continue
    out[id] = { file, durationMs, from, to }
  }
  return out
}

/** { url, durationMs, from, to } of the self-hosted clip for a reciter, or null (use the timed cut). */
export function staticClipFor(manifest, reciterId, base = '/') {
  const e = manifest?.[reciterId]
  return e ? { url: `${base}${CLIPS_DIR}/${e.file}`, durationMs: e.durationMs, from: e.from, to: e.to } : null
}

/**
 * Loads the manifest once (cached). It never throws: offline, a 404, or the SPA fallback answering index.html all give an
 * empty manifest, and a failed load is not cached, so a later start retries.
 */
export function createManifestLoader(fetchImpl = (...a) => globalThis.fetch(...a), base = '/') {
  let cached = null
  return {
    load() {
      if (!cached) {
        cached = (async () => {
          const res = await fetchImpl(`${base}${CLIPS_DIR}/${MANIFEST_FILE}`)
          if (!res.ok) throw new Error(`HTTP ${res.status}`)
          return parseManifest(await res.json())
        })().catch(() => { cached = null; return {} })
      }
      return cached
    },
  }
}

/**
 * The ffmpeg audio filter (build script): decode, cut by SAMPLE (from/to in ms of the decoded timeline), restart the clock,
 * fade 15 ms in and 30 ms out. Cutting after decoding (atrim) is exact; `-ss` on an mp3 input would snap to frames.
 */
export function clipFilter({ from, to, sampleRate }) {
  const start = Math.round((from / 1000) * sampleRate)
  const end = Math.round((to / 1000) * sampleRate)
  const dur = (end - start) / sampleRate
  if (dur * 1000 < FADE_IN_MS + FADE_OUT_MS + 100) throw new Error(`clip too short to fade (${Math.round(dur * 1000)} ms)`)
  return [
    `atrim=start_sample=${start}:end_sample=${end}`,
    'asetpts=PTS-STARTPTS',
    `afade=t=in:st=0:d=${FADE_IN_MS / 1000}`,
    `afade=t=out:st=${(dur - FADE_OUT_MS / 1000).toFixed(6)}:d=${FADE_OUT_MS / 1000}`,
  ].join(',')
}
