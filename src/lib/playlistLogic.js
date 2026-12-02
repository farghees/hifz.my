// Pure playlist logic: ordering, shuffle, repeat, next/prev, what happens when
// a playlist item (a whole surah or an excerpt of one) finishes. Items are { id, kind, surah, from?, to? }
// (lib/playlistItems.js); the current item is always identified by its id, because one surah can
// appear several times. No React, no storage — unit tested in playlistLogic.test.js.
import { itemCovers } from './playlistItems.js'

/** Suggested starter set (Al-Kahfi, Yasin, Al-Waqi'ah, Al-Mulk) offered when the playlist is empty. */
export const STARTER = [18, 36, 56, 67]

/** Fisher-Yates over a copy. The item with id `first` (if present) is pinned to the front. rng() -> [0,1). */
export function shuffleOrder(items, rng = Math.random, first = null) {
  const rest = items.filter((it) => it.id !== first)
  for (let i = rest.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    ;[rest[i], rest[j]] = [rest[j], rest[i]]
  }
  const pinned = first != null ? items.find((it) => it.id === first) : null
  return pinned ? [pinned, ...rest] : rest
}

/** The play order: the list as-is, or a shuffle that starts at the item `current` (an id). */
export const buildOrder = (items, { shuffle = false, current = null, rng = Math.random } = {}) =>
  shuffle ? shuffleOrder(items, rng, current) : items.slice()

/**
 * The item `delta` steps from the item with id `currentId` in `order`.
 * At the ends: wraps when `repeat`, otherwise null. If the current item is not in the order
 * (e.g. it was just removed) forward goes to the first item and backward to the last.
 */
export function stepOrder(order, currentId, delta, repeat = false) {
  if (!order.length) return null
  const idx = order.findIndex((it) => it.id === currentId)
  if (idx < 0) return delta >= 0 ? order[0] : order[order.length - 1]
  const n = idx + delta
  if (n >= 0 && n < order.length) return order[n]
  return repeat ? order[((n % order.length) + order.length) % order.length] : null
}

/**
 * What to do when the current item is done (a chapter's audio fired 'ended', or an excerpt reached
 * the end of its last ayah). Playlist mode always continues through the list (wrapping only with
 * repeat); otherwise the plain "next surah" auto-advance setting decides.
 *  -> { type: 'item', item } | { type: 'chapter', id } | { type: 'stop' }
 */
export function decideAfterEnded({ playlistMode, order, currentId, current, repeat, autoAdvance, lastChapter = 114 }) {
  if (playlistMode) {
    const item = stepOrder(order, currentId, 1, repeat)
    return item == null ? { type: 'stop' } : { type: 'item', item }
  }
  return autoAdvance && current < lastChapter ? { type: 'chapter', id: current + 1 } : { type: 'stop' }
}

/** "3/7" position of the item with id `currentId` in the order (null when it is not part of the playlist). */
export function positionIn(order, currentId) {
  const idx = order.findIndex((it) => it.id === currentId)
  return idx < 0 ? null : { pos: idx + 1, total: order.length }
}

/** Which item plays a tapped ayah: the current one if it covers it, else the first that does, else null. */
export function itemContaining(order, surah, ayah, currentId = null) {
  const cur = order.find((it) => it.id === currentId)
  if (cur && itemCovers(cur, surah, ayah)) return cur
  return order.find((it) => itemCovers(it, surah, ayah)) ?? null
}

/** Total duration in ms when every item's duration (keyed by item id) is known, else null. */
export function totalDuration(items, durations) {
  let sum = 0
  for (const it of items) {
    if (!Number.isFinite(durations[it.id])) return null
    sum += durations[it.id]
  }
  return sum
}

/** "1h 05m" / "9m" (units come from the translator `t`: time.hm / time.m). */
export function formatDuration(ms, t) {
  const m = Math.round(ms / 60000)
  const h = Math.floor(m / 60)
  return h ? t('time.hm', { h, m: String(m % 60).padStart(2, '0') }) : t('time.m', { m })
}
