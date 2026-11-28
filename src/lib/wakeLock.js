export const READING_IDLE_MS = 2 * 60 * 1000

/**
 * Should the screen wake lock be held right now?
 *  - setting off            -> never
 *  - audio playing          -> yes
 *  - reading (surah/juz/page view) -> yes while the last scroll/touch/key was < idleMs ago
 *  - anything else (home, settings, paused + idle) -> no
 */
export function shouldHoldWakeLock({ enabled, playing, reading, lastActivity, now, idleMs = READING_IDLE_MS }) {
  if (!enabled) return false
  if (playing) return true
  return Boolean(reading) && now - lastActivity < idleMs
}

export const isReadingPath = (pathname) => /^\/(surah|juz|page)\//.test(pathname)
