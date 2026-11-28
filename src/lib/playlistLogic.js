// Pure playlist ("Senarai Main") logic: ordering, shuffle, repeat, next/prev, what happens when
// a surah's audio ends. No React, no storage — unit tested in playlistLogic.test.js.

/** Suggested starter set (Al-Kahfi, Yasin, Al-Waqi'ah, Al-Mulk) offered when the playlist is empty. */
export const STARTER = [18, 36, 56, 67]

/** Fisher-Yates over a copy. `first` (if present in ids) is pinned to the front. rng() -> [0,1). */
export function shuffleOrder(ids, rng = Math.random, first = null) {
  const rest = ids.filter((id) => id !== first)
  for (let i = rest.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    ;[rest[i], rest[j]] = [rest[j], rest[i]]
  }
  return first != null && ids.includes(first) ? [first, ...rest] : rest
}

/** The play order: the list as-is, or a shuffle that starts at `current`. */
export const buildOrder = (items, { shuffle = false, current = null, rng = Math.random } = {}) =>
  shuffle ? shuffleOrder(items, rng, current) : items.slice()

/**
 * Surah id `delta` steps from `current` in `order`.
 * At the ends: wraps when `repeat`, otherwise null. If `current` is not in the order
 * (e.g. it was just removed) forward goes to the first item and backward to the last.
 */
export function stepOrder(order, current, delta, repeat = false) {
  if (!order.length) return null
  const idx = order.indexOf(current)
  if (idx < 0) return delta >= 0 ? order[0] : order[order.length - 1]
  const n = idx + delta
  if (n >= 0 && n < order.length) return order[n]
  return repeat ? order[((n % order.length) + order.length) % order.length] : null
}

/**
 * What to do when a chapter's audio fires 'ended'.
 * Playlist mode always continues through the list (wrapping only with repeat);
 * otherwise the plain "next surah" auto-advance setting decides.
 */
export function decideAfterEnded({ playlistMode, order, current, repeat, autoAdvance, lastChapter = 114 }) {
  if (playlistMode) {
    const id = stepOrder(order, current, 1, repeat)
    return id == null ? { type: 'stop' } : { type: 'chapter', id }
  }
  return autoAdvance && current < lastChapter ? { type: 'chapter', id: current + 1 } : { type: 'stop' }
}

/** "3/7" position of `current` in the order (null when it is not part of the playlist). */
export function positionIn(order, current) {
  const idx = order.indexOf(current)
  return idx < 0 ? null : { pos: idx + 1, total: order.length }
}

/** Total duration in ms when every item's duration is known, else null. */
export function totalDuration(ids, durations) {
  let sum = 0
  for (const id of ids) {
    if (!Number.isFinite(durations[id])) return null
    sum += durations[id]
  }
  return sum
}

export function formatDuration(ms) {
  const m = Math.round(ms / 60000)
  const h = Math.floor(m / 60)
  return h ? `${h}j ${String(m % 60).padStart(2, '0')}m` : `${m}m`
}
