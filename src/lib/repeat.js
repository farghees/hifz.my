// Repeat / loop state machine. Pure: the player calls nextOnEnd() whenever playback reaches
// the end of an ayah and executes the returned action.
//
// Semantics (documented choice):
//  - mode 'off'   : play straight through.
//  - mode 'ayah'  : every ayah is played `count` times in total, then playback moves on.
//                   count = Infinity stays on the current ayah until the user moves manually.
//  - mode 'range' : ayahs from..to (inclusive) are looped `loops` times in total, then playback
//                   continues past `to` (or stops at the chapter end). Infinity loops forever.
//                   Ayahs before `from` / after `to` play normally.

export const AYAH_COUNTS = [1, 3, 5, 10, Infinity]
export const RANGE_LOOPS = [2, 3, 5, 10, Infinity]
export const DEFAULT_REPEAT = { mode: 'off', count: 3, from: 1, to: 1, loops: Infinity, chapter: null }

/** Clamp/repair a persisted repeat config. maxAyah = ayah count of the current chapter (optional). */
export function normalizeRepeat(r = {}, maxAyah = Infinity) {
  const mode = ['off', 'ayah', 'range'].includes(r.mode) ? r.mode : 'off'
  const num = (v, d) => (Number.isFinite(v) ? Math.max(1, Math.floor(v)) : d)
  let from = Math.min(num(r.from, 1), maxAyah)
  let to = Math.min(num(r.to, from), maxAyah)
  if (from > to) [from, to] = [to, from]
  const count = r.count === Infinity || r.count === 'inf' ? Infinity : num(r.count, 3)
  const loops = r.loops === Infinity || r.loops === 'inf' || r.loops == null ? Infinity : Math.max(2, num(r.loops, 2))
  const chapter = Number.isInteger(r.chapter) ? r.chapter : null
  return { mode, count, from, to, loops, chapter }
}

/** Infinity is not JSON-safe (it serialises to null) — store it as 'inf'. */
export const serializeRepeat = (r) => ({ ...r, count: r.count === Infinity ? 'inf' : r.count, loops: r.loops === Infinity ? 'inf' : r.loops })

/** A range loop only applies inside the chapter it was set for. */
export const effectiveRepeat = (r, chapter) => (r.mode === 'range' && r.chapter && r.chapter !== chapter ? { ...r, mode: 'off' } : r)

/**
 * @param state  { index, plays }  index = timings index of the ayah that just ended,
 *               plays = completed plays of it (or loops of the range) BEFORE this end
 * @param repeat repeat config
 * @param ayahs  array of ayah numbers, parallel to timings
 * @returns { action: 'next'|'replay'|'goto'|'end', index, plays }
 *   next   -> keep playing into index (= index + 1)
 *   replay -> seek back to the start of `index` (same ayah)
 *   goto   -> seek to the start of `index` (range start)
 *   end    -> that was the last ayah: let the chapter finish
 */
export function nextOnEnd(state, repeat, ayahs) {
  const { index, plays } = state
  const last = ayahs.length - 1
  const advance = () => (index < last ? { action: 'next', index: index + 1, plays: 0 } : { action: 'end', index, plays: 0 })
  if (repeat.mode === 'ayah') {
    const done = plays + 1
    if (repeat.count === Infinity || done < repeat.count) return { action: 'replay', index, plays: done }
    return advance()
  }
  if (repeat.mode === 'range') {
    const fromIdx = ayahs.indexOf(repeat.from)
    const toIdx = ayahs.indexOf(repeat.to)
    if (fromIdx >= 0 && toIdx >= fromIdx && index === toIdx) {
      const done = plays + 1
      if (repeat.loops === Infinity || done < repeat.loops) return { action: 'goto', index: fromIdx, plays: done }
      return advance()
    }
    // inside / outside the range but not at its end: keep the loop counter while inside
    const inside = fromIdx >= 0 && index >= fromIdx && index < toIdx
    const r = advance()
    return inside ? { ...r, plays } : r
  }
  return advance()
}
