// The QDC chapter audio files omit the Bismillah for most reciters (verse 1 starts at ~0 ms), so the player recites it
// first: the SAME reciter's Bismillah, cut from their chapter-1 file (verse 1:1, the window in verse_timings), then
// continues with the surah's own file. Pure decision logic here; the playback wiring is in hooks/usePlayer.jsx.
// Times are milliseconds, timings are normalized (lib/timing.js normalizeTimings).

/** Surah 1 has the Bismillah as its ayah 1; surah 9 has none. */
export const NO_BISMILLAH = new Set([1, 9])

/**
 * Reciters whose chapter-1 file has no usable 1:1 window (QDC lists 1:1 as 80-80 ms, zero length, and the file starts
 * at 1:2) borrow the same person's other recording: 173 "al-Afasy (streaming)" -> 7 "al-Afasy (murattal)".
 */
export const BISMILLAH_SOURCE_ALIAS = { 173: 7 }
export const bismillahSource = (reciterId) => BISMILLAH_SOURCE_ALIAS[reciterId] ?? reciterId

export const MIN_CLIP_MS = 500 // a 1:1 window shorter than this is not a recitation
export const TAIL_MS = 200 // the clip ends at most this long after the last word of 1:1 (and GUARD_MS before 1:2, below)
export const GUARD_MS = 120 // the clip ends at least this long before the next ayah (1:2) opens: covers the 25 ms stop timer (2-22 ms measured) and a timeupdate-only stop (60-112 ms measured with the timer throttled)
export const MIN_TAIL_MS = 60 // ...but never earlier than this after the last word of 1:1 ends (QDC word ends lead the audio by ~150 ms)
export const IN_FILE_RATIO = 0.6 // verse 1 starting after >= 60 % of a Bismillah's length = a preamble is in the file

/** { from, to } of the Bismillah inside a reciter's chapter-1 timings, or null when the file has no usable 1:1. */
export function bismillahClip(ch1Timings = []) {
  const v = ch1Timings.find((t) => t.ayah === 1)
  if (!v) return null
  const lastWordEnd = v.segments.reduce((m, s) => Math.max(m, s[2]), 0)
  let to = lastWordEnd > v.from ? Math.min(v.to, lastWordEnd + TAIL_MS) : v.to
  // 1:2 can open exactly where the tail ends (Shuraim: 1:2 at 2751 ms = last word 2551 + 200). The element's stop timer
  // overshoots (a few tens of ms, up to ~110 ms when only 'timeupdate' stops it), which would play the attack of "Al-hamdu"
  // after the Bismillah: stay GUARD_MS clear of it, but keep at least MIN_TAIL_MS of tail after the last word.
  const next = ch1Timings.find((t) => t.ayah === 2)
  if (next && next.from > v.from) {
    const floor = lastWordEnd > v.from ? lastWordEnd + MIN_TAIL_MS : v.from + MIN_CLIP_MS // no word segments: keep a plausible clip
    to = Math.min(to, Math.max(next.from - GUARD_MS, floor))
  }
  return to - v.from >= MIN_CLIP_MS ? { from: v.from, to } : null
}

/**
 * True when a surah's own file already opens with the Bismillah: its ayah 1 starts only after a preamble about as long
 * as the Bismillah (e.g. Yasser Ad-Dussary: 67:1 at 7.39 s, 32:1 at 3.16 s, 2:1 at 3.08 s, against a 2.8 s Bismillah).
 * Verse 1 starting at 0..~2 s (a silent lead-in, e.g. AbdulBaset Mujawwad) is not a Bismillah.
 */
export function fileHasBismillah(clip, surahTimings = []) {
  const v1 = surahTimings.find((t) => t.ayah === 1)
  return Boolean(clip && v1 && v1.from >= IN_FILE_RATIO * (clip.to - clip.from))
}

/** Would starting `chapter` at `ayah` even ask for a Bismillah (before the data decides)? */
export const wantsBismillah = ({ enabled, chapter, ayah, play = true }) =>
  Boolean(enabled && play && ayah === 1 && !NO_BISMILLAH.has(chapter))

/**
 * The full decision once the reciter's chapter-1 timings and the surah's timings are known.
 * `staticClip` ({ url, from, to } from lib/bismillahClips.js: a self-hosted pre-trimmed mp3 whose source window was
 * from..to of the chapter-1 file) wins over the timed cut: the whole file is played and ends by itself, so there is no
 * stop time and the chapter-1 timings are not needed. The surah-file check uses the same source window either way.
 * -> { play: true, source: 'static', url, clip: { from: 0, to: Infinity } }   the player plays `url` to its end
 *  | { play: true, source: 'timed', clip: { from, to } }                      the player plays the chapter-1 file from..to
 *  | { play: false, reason }
 */
export function decideBismillah({ want, ch1Timings, surahTimings, staticClip }) {
  if (!want) return { play: false, reason: 'not-wanted' }
  if (staticClip) {
    if (fileHasBismillah(staticClip, surahTimings)) return { play: false, reason: 'in-file' }
    return { play: true, source: 'static', url: staticClip.url, clip: { from: 0, to: Infinity } }
  }
  const clip = bismillahClip(ch1Timings)
  if (!clip) return { play: false, reason: 'no-clip' }
  if (fileHasBismillah(clip, surahTimings)) return { play: false, reason: 'in-file' }
  return { play: true, source: 'timed', clip }
}
