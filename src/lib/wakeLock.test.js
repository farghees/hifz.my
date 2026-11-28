import { describe, expect, it } from 'vitest'
import { isReadingPath, shouldHoldWakeLock } from './wakeLock.js'

const base = { enabled: true, playing: false, reading: false, lastActivity: 0, now: 1000, idleMs: 120000 }

describe('shouldHoldWakeLock', () => {
  it('holds while audio is playing, even on the home view and when idle', () => {
    expect(shouldHoldWakeLock({ ...base, playing: true, now: 10 ** 9 })).toBe(true)
  })
  it('holds while reading with recent activity', () => {
    expect(shouldHoldWakeLock({ ...base, reading: true, now: 119999 })).toBe(true)
  })
  it('releases once reading has been idle for 2 minutes', () => {
    expect(shouldHoldWakeLock({ ...base, reading: true, now: 120000 })).toBe(false)
  })
  it('does not hold when idle on home/settings with audio paused', () => {
    expect(shouldHoldWakeLock({ ...base, reading: false, now: 1000 })).toBe(false)
  })
  it('never holds when the setting is off', () => {
    expect(shouldHoldWakeLock({ ...base, enabled: false, playing: true, reading: true })).toBe(false)
  })
  it('detects reader routes', () => {
    expect(['/surah/2', '/surah/2/255', '/juz/30', '/page/604'].every(isReadingPath)).toBe(true)
    expect(['/', '/playlist', '/surah'].some(isReadingPath)).toBe(false)
  })
})
