// Tiny fixed-window limiter, in memory (one process, so that is enough). The map is hard-capped:
// when it is full the oldest window is evicted (Map keeps insertion order), so memory and work per call stay O(1).
export const MAX_LIMITER_KEYS = 10_000

export function createRateLimiter({ limit, windowMs, now = Date.now, maxKeys = MAX_LIMITER_KEYS }) {
  const hits = new Map() // key -> { start, n }, ordered by window start
  return (key) => {
    const t = now()
    const h = hits.get(key)
    if (h && t - h.start < windowMs) {
      h.n += 1
      return h.n <= limit
    }
    hits.delete(key) // a fresh window moves the key to the newest position
    hits.set(key, { start: t, n: 1 })
    if (hits.size > maxKeys) hits.delete(hits.keys().next().value)
    return true
  }
}
