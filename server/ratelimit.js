// Tiny fixed-window per-key limiter (in memory; one process, so that is enough).
export function createRateLimiter({ limit, windowMs, now = Date.now }) {
  const hits = new Map() // key -> { start, n }
  return (key) => {
    const t = now()
    if (hits.size > 5000) for (const [k, h] of hits) if (t - h.start >= windowMs) hits.delete(k)
    const h = hits.get(key)
    if (!h || t - h.start >= windowMs) {
      hits.set(key, { start: t, n: 1 })
      return true
    }
    h.n += 1
    return h.n <= limit
  }
}
