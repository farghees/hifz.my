// Pure helpers for chapter-audio verse timings (all times in milliseconds).
// Source shape (api.qurancdn.com ... audio_files?segments=true):
//   verse_timings: [{ verse_key: "2:255", timestamp_from, timestamp_to, segments: [[word, from, to], ...] }]
// NB: the API's own `duration` field is negative/meaningless — everything derives from from/to.

/** Turn the raw API verse_timings into a clean, sorted array of { ayah, from, to, segments }. */
export function normalizeTimings(raw = []) {
  const list = []
  for (const t of raw) {
    const ayah = Number(String(t.verse_key).split(':')[1])
    const from = Number(t.timestamp_from)
    const to = Number(t.timestamp_to)
    if (!Number.isFinite(ayah) || !Number.isFinite(from) || !Number.isFinite(to) || to <= from) continue
    const segments = []
    for (const s of t.segments ?? []) {
      if (!Array.isArray(s) || s.length < 3) continue
      const w = Number(s[0])
      // segment ends can overrun the verse end (seen on 1:3) -> clamp into the verse window
      const sf = Math.min(Math.max(Number(s[1]), from), to)
      const st = Math.min(Math.max(Number(s[2]), sf), to)
      if (Number.isInteger(w) && w > 0 && Number.isFinite(sf) && Number.isFinite(st)) segments.push([w, sf, st])
    }
    list.push({ ayah, from, to, segments })
  }
  return list.sort((a, b) => a.from - b.from)
}

/**
 * Index of the ayah being recited at time tMs: the last ayah whose start <= t.
 * Returns -1 before the first ayah (bismillah/ta'awwuz intro window) or for an empty list.
 * Past the end it keeps returning the last index.
 */
export function findAyahIndex(timings, tMs) {
  let lo = 0
  let hi = timings.length - 1
  let ans = -1
  while (lo <= hi) {
    const mid = (lo + hi) >> 1
    if (timings[mid].from <= tMs) { ans = mid; lo = mid + 1 } else hi = mid - 1
  }
  return ans
}

/** 1-based word number being recited at tMs within an ayah's segments, 0 if none yet. */
export function findWordIndex(segments, tMs) {
  let ans = 0
  for (const [w, from] of segments) {
    if (from <= tMs) ans = w
    else break
  }
  return ans
}

export const indexOfAyah = (timings, ayah) => timings.findIndex((t) => t.ayah === ayah)

/** True when the audio playhead is about to leave the ayah window (guard in ms before its end). */
export const isAtAyahEnd = (timing, tMs, guardMs) => tMs >= timing.to - guardMs
