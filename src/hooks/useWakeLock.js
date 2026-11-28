import { useEffect, useRef } from 'react'
import { useLocation } from 'react-router-dom'
import { isReadingPath, READING_IDLE_MS, shouldHoldWakeLock } from '../lib/wakeLock.js'
import { usePlayer } from './usePlayer.jsx'
import { useSettings } from './useSettings.jsx'

const ACTIVITY_EVENTS = ['scroll', 'touchstart', 'touchmove', 'keydown', 'pointerdown', 'wheel']

/**
 * Screen Wake Lock while audio plays or the user is reading (2 min after the last activity).
 * Feature-detected and failure-silent: unsupported browsers / denied requests just do nothing.
 */
export function useWakeLock() {
  const { settings } = useSettings()
  const { ui } = usePlayer()
  const { pathname } = useLocation()
  const sentinel = useRef(null)
  const pending = useRef(false)
  const last = useRef(Date.now())
  const timer = useRef(null)
  const state = useRef({})
  state.current = { enabled: settings.keepAwake, playing: ui.playing, reading: isReadingPath(pathname) }

  const idleMs = () => globalThis.__hifzWakeIdleMs ?? READING_IDLE_MS

  const evaluate = useRef(() => {})
  evaluate.current = () => {
    const wl = navigator.wakeLock
    if (!wl?.request) return
    clearTimeout(timer.current)
    const hold = shouldHoldWakeLock({ ...state.current, lastActivity: last.current, now: Date.now(), idleMs: idleMs() })
    if (hold && !sentinel.current && !pending.current && document.visibilityState === 'visible') {
      pending.current = true
      wl.request('screen').then((s) => {
        sentinel.current = s
        s.addEventListener?.('release', () => { if (sentinel.current === s) sentinel.current = null })
      }).catch(() => { /* battery saver / not allowed: stay silent */ }).finally(() => { pending.current = false; evaluate.current() })
    } else if (!hold && sentinel.current) {
      const s = sentinel.current
      sentinel.current = null
      Promise.resolve(s.release?.()).catch(() => {})
    }
    // re-check when the reading window would expire
    if (hold && !state.current.playing) timer.current = setTimeout(() => evaluate.current(), Math.max(50, last.current + idleMs() - Date.now() + 20))
  }

  useEffect(() => {
    const onActivity = () => { last.current = Date.now(); evaluate.current() }
    const onVis = () => { if (document.visibilityState === 'visible') evaluate.current() }
    ACTIVITY_EVENTS.forEach((e) => window.addEventListener(e, onActivity, { passive: true, capture: true }))
    document.addEventListener('visibilitychange', onVis)
    return () => {
      ACTIVITY_EVENTS.forEach((e) => window.removeEventListener(e, onActivity, { capture: true }))
      document.removeEventListener('visibilitychange', onVis)
      clearTimeout(timer.current)
      sentinel.current?.release?.()?.catch?.(() => {})
      sentinel.current = null
    }
  }, [])

  // route change counts as activity; setting / playing changes re-evaluate immediately
  useEffect(() => { last.current = Date.now(); evaluate.current() }, [pathname])
  useEffect(() => { evaluate.current() }, [settings.keepAwake, ui.playing])
}
