// Runtime audio API (browser -> api.qurancdn.com, CORS *). Audio files themselves stream
// straight from download.quranicaudio.com (never proxied).
import { sessionGet, sessionSet } from './storage.js'
import { normalizeTimings } from './timing.js'

const QDC = 'https://api.qurancdn.com/api/qdc/audio'
const memo = new Map()

async function getJson(url, tries = 2) {
  let last
  for (let i = 0; i < tries; i++) {
    try {
      const res = await fetch(url, { headers: { Accept: 'application/json' } })
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      return await res.json()
    } catch (err) {
      last = err
      await new Promise((r) => setTimeout(r, 400 * (i + 1)))
    }
  }
  throw last
}

function cached(key, loader, { session = false } = {}) {
  if (memo.has(key)) return memo.get(key)
  const stored = session ? sessionGet(key) : null
  const p = stored ? Promise.resolve(stored) : loader().then((v) => { if (session) sessionSet(key, v); return v })
  p.catch(() => memo.delete(key))
  memo.set(key, p)
  return p
}

/** [{ id, name, style, qirat, label }] — `id` is the qdc id used for BOTH picker and audio. */
export function fetchReciters() {
  return cached('hifz.reciters.v1', async () => {
    const json = await getJson(`${QDC}/reciters?locale=en`)
    const list = (json.reciters ?? []).map((r) => ({
      id: r.id,
      name: r.translated_name?.name || r.name,
      style: r.style?.name ?? '',
      qirat: r.qirat?.name ?? '',
    }))
    if (!list.length) throw new Error('empty reciter list')
    return list.sort((a, b) => a.name.localeCompare(b.name) || a.style.localeCompare(b.style))
  }, { session: true })
}

/** "Name · Style" — adds "#id" only when two entries would otherwise look identical. */
export function reciterLabel(r, all = []) {
  const base = r.style ? `${r.name} · ${r.style}` : r.name
  const clash = all.some((o) => o.id !== r.id && o.name === r.name && o.style === r.style)
  return clash ? `${base} (#${r.id})` : base
}

/** { url, timings, durationMs, chapter, reciterId } for one chapter + reciter. */
export function fetchTrack(reciterId, chapter) {
  return cached(`hifz.track.v1.${reciterId}.${chapter}`, async () => {
    const json = await getJson(`${QDC}/reciters/${reciterId}/audio_files?chapter=${chapter}&segments=true`)
    const file = json.audio_files?.[0]
    if (!file?.audio_url) throw new Error('no audio file')
    return {
      url: file.audio_url,
      timings: normalizeTimings(file.verse_timings),
      durationMs: Number(file.duration) || 0,
      chapter,
      reciterId,
    }
  }, { session: true })
}

/** Chapter audio duration in ms for one reciter (no segments -> a tiny response). */
export function fetchDuration(reciterId, chapter) {
  return cached(`hifz.dur.v1.${reciterId}.${chapter}`, async () => {
    const json = await getJson(`${QDC}/reciters/${reciterId}/audio_files?chapter=${chapter}`)
    const d = Number(json.audio_files?.[0]?.duration)
    if (!Number.isFinite(d) || d <= 0) throw new Error('no duration')
    return d
  }, { session: true })
}
