// Pure playback-sync step (the brain of the player tick). Given the sync state, the current
// playhead and the chapter timings it decides which ayah is current and when to repeat / loop.
//   state  : { idx, handled, expected, plays, lastT }
//   idx      last observed timings index (null = unsynced, -1 = intro before the first ayah)
//   handled  index whose end was already processed (avoids double-firing)
//   expected index we anticipate next (natural advance keeps range-loop counters; a seek resets)
// Returns { state, effects } where effects are executed by the caller:
//   { type: 'seek', ms }  { type: 'ayah', ayah }  { type: 'listened', ayah }  { type: 'rangeEnd' }
// `stopAfter` (an ayah number, optional) makes a playlist excerpt end: once the end of that ayah is
// reached and no repeat/loop seeks back, 'rangeEnd' fires exactly once (a plain threshold test, so a
// late/throttled tick that jumped past the end still ends the range).
import { nextOnEnd } from './repeat.js'
import { findAyahIndex } from './timing.js'

export const SEEK_TOL_MS = 40 // an mp3 seek can land a few ms early; don't flip to the previous ayah
export const END_GUARD_MS = 80 // fire the end-of-ayah logic this long (x playback rate) before `to`

export const freshSync = () => ({ idx: null, handled: null, expected: null, plays: 0, lastT: 0, rangeFired: false })

export function stepSync(prev, tMs, timings, repeat, rate = 1, stopAfter = null) {
  const s = { ...prev }
  const effects = []
  const ayahs = timings.map((t) => t.ayah)

  /** End of ayah i reached. Returns true when the repeat logic seeks back. */
  const finish = (i) => {
    s.handled = i
    const act = nextOnEnd({ index: i, plays: s.plays }, repeat, ayahs)
    effects.push({ type: 'listened', ayah: ayahs[i] })
    s.plays = act.plays
    if (act.action === 'replay' || act.action === 'goto') {
      s.idx = act.index; s.handled = null; s.expected = null
      effects.push({ type: 'seek', ms: timings[act.index].from }, { type: 'ayah', ayah: ayahs[act.index] })
      return true
    }
    if (act.action === 'next') s.expected = act.index
    return false // 'end': the media element's own 'ended' event takes over
  }

  if (tMs < s.lastT - 200) s.handled = null // user dragged backwards: arm the boundary again
  s.lastT = tMs
  const idxT = findAyahIndex(timings, tMs + SEEK_TOL_MS)
  if (idxT !== s.idx) {
    // boundary crossed without being handled (stalled tick / throttled tab): process it late
    const missed = s.idx >= 0 && s.handled !== s.idx && idxT === s.idx + 1
    if (missed && finish(s.idx)) return { state: s, effects }
    if (idxT !== s.expected) s.plays = 0 // not the advance we anticipated -> user seek: reset counters
    s.idx = idxT; s.handled = null; s.expected = null
    if (idxT >= 0) effects.push({ type: 'ayah', ayah: ayahs[idxT] })
  }
  const cur = s.idx >= 0 ? timings[s.idx] : null
  if (cur && s.handled !== s.idx && tMs >= cur.to - END_GUARD_MS * rate) finish(s.idx)
  if (stopAfter != null && !s.rangeFired && !effects.some((e) => e.type === 'seek')) {
    const last = timings[ayahs.indexOf(stopAfter)]
    if (last && tMs >= last.to - END_GUARD_MS * rate) { s.rangeFired = true; effects.push({ type: 'rangeEnd' }) }
  }
  return { state: s, effects }
}
