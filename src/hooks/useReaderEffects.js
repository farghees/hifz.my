import { useEffect, useRef, useState } from 'react'
import { useProgressActions } from './useProgress.js'

const DWELL_MS = 1800

/**
 * Marks ayat as "read" (and moves the last-read pointer) once they have sat in a band across the
 * reading area of the viewport (below the header, above the player) for DWELL_MS. `deps` re-binds when the rendered list changes.
 */
export function useReadTracking(containerRef, deps) {
  const { mark, last } = useProgressActions()
  useEffect(() => {
    const root = containerRef.current
    if (!root || typeof IntersectionObserver === 'undefined') return
    const timers = new Map()
    // the band is the area actually visible to the reader: below the sticky header, above the player
    const css = getComputedStyle(document.documentElement)
    const top = (parseFloat(css.getPropertyValue('--header-h')) || 64) + 8
    const bottom = parseFloat(css.getPropertyValue('--player-h')) || 0
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) {
        const el = e.target
        if (e.isIntersecting) {
          if (timers.has(el)) continue
          timers.set(el, setTimeout(() => {
            timers.delete(el)
            const s = Number(el.dataset.s)
            const n = Number(el.dataset.n)
            mark('read', s, n, n)
            last(s, n, 'read')
          }, DWELL_MS))
        } else if (timers.has(el)) {
          clearTimeout(timers.get(el))
          timers.delete(el)
        }
      }
    }, { rootMargin: `-${top}px 0px -${bottom}px 0px` })
    root.querySelectorAll('[data-s][data-n]').forEach((el) => io.observe(el))
    return () => { io.disconnect(); timers.forEach(clearTimeout) }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps)
}

const prefersReducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

export const ayahElement = (s, n) => document.getElementById(`a-${s}-${n}`)

/** Scroll an ayah into the comfortable reading band (below the sticky header, above the player). */
export function scrollAyahIntoView(el, { force = false, smooth = true } = {}) {
  if (!el) return
  const css = getComputedStyle(document.documentElement)
  const header = parseFloat(css.getPropertyValue('--header-h')) || 64
  const player = parseFloat(css.getPropertyValue('--player-h')) || 0
  const r = el.getBoundingClientRect()
  const tb = document.querySelector('.toolbar')
  const tbH = tb && getComputedStyle(tb).position === 'sticky' ? tb.offsetHeight : 0
  const top = header + tbH + 12
  const bottom = window.innerHeight - player - 12
  if (!force && r.top >= top && r.bottom <= bottom) return
  const tall = r.height > (bottom - top) * 0.8
  window.scrollTo({
    top: window.scrollY + r.top - (tall ? top : Math.max(top, (top + bottom) / 2 - r.height / 2)),
    behavior: smooth && !prefersReducedMotion() ? 'smooth' : 'auto',
  })
}

/** Deep link (/surah/2/255 or /surah/2/285-286): scroll to the first ayah once the list is rendered and flash the range; otherwise scroll to top. */
export function useScrollToTarget(target, ready, key) {
  useEffect(() => {
    if (!ready) return
    if (!target) { window.scrollTo(0, 0); return }
    let cancelled = false
    const go = () => { if (!cancelled) scrollAyahIntoView(ayahElement(target.s, target.n), { force: true, smooth: false }) }
    go()
    // layout above the target (fonts, content-visibility estimates) can still shift: settle twice
    const t1 = setTimeout(go, 150)
    const t2 = setTimeout(go, 600)
    const els = []
    for (let n = target.n; n <= (target.to ?? target.n); n++) { const el = ayahElement(target.s, n); if (el) els.push(el) }
    els.forEach((el) => el.classList.add('flash'))
    const t3 = setTimeout(() => els.forEach((el) => el.classList.remove('flash')), 2600)
    return () => { cancelled = true; clearTimeout(t1); clearTimeout(t2); clearTimeout(t3); els.forEach((el) => el.classList.remove('flash')) }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, key, target?.s, target?.n, target?.to])
}

/** Follow-along: keep the playing ayah visible while audio advances. */
export function useFollowScroll(chapter, ayah, follow) {
  const mounted = useRef(false)
  useEffect(() => {
    // skip the mount run so a deep link (/surah/2/255) is never fought by an older playing ayah
    if (!mounted.current) { mounted.current = true; return }
    if (!follow || !chapter || !ayah) return
    scrollAyahIntoView(ayahElement(chapter, ayah))
  }, [chapter, ayah, follow])
}

const idle = (fn) => {
  if (typeof requestIdleCallback === 'function') { const id = requestIdleCallback(fn, { timeout: 120 }); return () => cancelIdleCallback(id) }
  const id = setTimeout(fn, 16)
  return () => clearTimeout(id)
}

/**
 * Progressive rendering of long lists (Al-Baqarah = 286 ayat): paint the first `first` rows at once,
 * then append `step` more per idle slice until `total`. `immediate` renders everything in one go
 * (deep links need every row above the target in place before scrolling to it).
 */
export function useProgressiveCount(total, key, immediate, first = 24, step = 48) {
  const initial = immediate ? total : Math.min(total, first)
  const [state, setState] = useState({ key, n: initial })
  const n = state.key === key ? Math.max(state.n, initial) : initial
  useEffect(() => {
    if (n >= total) return
    return idle(() => setState({ key, n: Math.min(total, n + step) }))
  }, [n, total, key, step])
  return n
}
