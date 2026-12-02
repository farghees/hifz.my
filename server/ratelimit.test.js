import { describe, expect, it } from 'vitest'
import { createRateLimiter } from './ratelimit.js'

describe('createRateLimiter', () => {
  it('allows `limit` hits per window per key, then resets', () => {
    let t = 0
    const ok = createRateLimiter({ limit: 3, windowMs: 1000, now: () => t })
    expect([ok('a'), ok('a'), ok('a'), ok('a')]).toEqual([true, true, true, false])
    expect(ok('b')).toBe(true)
    t = 1000
    expect(ok('a')).toBe(true)
  })
  it('hard-caps the number of tracked keys, evicting the oldest first', () => {
    let t = 0
    const ok = createRateLimiter({ limit: 1, windowMs: 60_000, now: () => t, maxKeys: 100 })
    for (let i = 0; i < 5000; i++) { t = i; ok(`k${i}`) }
    // k0 was evicted long ago, so it starts a fresh window; a recent key is still limited
    expect(ok('k0')).toBe(true)
    expect(ok('k4999')).toBe(false)
  })
})
