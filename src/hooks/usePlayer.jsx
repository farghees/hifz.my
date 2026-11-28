// Chapter-audio player with verse-timing sync.
//  - ONE <audio> element per app; one MP3 per chapter+reciter; ayat are windows [from,to] in it.
//  - Engine state lives in refs (read by event handlers/timers, never stale closures);
//    React state only carries what the UI renders.
//  - A 50 ms tick finds the current ayah from currentTime, runs the repeat state machine at ayah
//    boundaries and publishes fast-changing values (time, word) through an external clock store
//    so only the progress bar and the active ayah re-render, not the whole verse list.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { fetchTrack } from '../lib/api.js'
import { effectiveRepeat, nextOnEnd, normalizeRepeat } from '../lib/repeat.js'
import { findAyahIndex, findWordIndex, indexOfAyah } from '../lib/timing.js'
import { useChapters } from './useData.jsx'
import { progressStore, useProgressActions } from './useProgress.js'
import { useReciters } from './useReciters.js'
import { useSettings } from './useSettings.jsx'
import { setLastRead } from '../progress.js'

const TICK_MS = 50
const PUBLISH_EVERY_S = 0.25
const SEEK_TOL_MS = 40 // an mp3 seek can land a few ms before the requested time; don't flip to the previous ayah
const RESTART_AFTER_MS = 2500 // "previous" restarts the ayah if it has been playing longer than this

const freshSync = () => ({ idx: null, handled: null, expected: null, plays: 0, lastT: 0 })

function createClock() {
  let s = { t: 0, dur: 0, word: 0, wordMax: 0 }
  const subs = new Set()
  return {
    get: () => s,
    set(patch) {
      if (Object.keys(patch).every((k) => s[k] === patch[k])) return
      s = { ...s, ...patch }
      subs.forEach((f) => f())
    },
    subscribe: (f) => { subs.add(f); return () => subs.delete(f) },
  }
}

const PlayerCtx = createContext(null)
const ClockCtx = createContext(null)

export function PlayerProvider({ children, onAutoAdvance }) {
  const { settings, set } = useSettings()
  const { chapters } = useChapters()
  const reciters = useReciters()
  const progress = useProgressActions()

  const [audio] = useState(() => (typeof Audio === 'undefined' ? null : new Audio()))
  const clock = useMemo(createClock, [])
  const [ui, setUi] = useState({ chapter: null, ayah: null, playing: false, loading: false, error: null, degraded: false })
  const [startPoint, setStartPoint] = useState(null) // where an idle "play" begins (registered by the reader)

  const trackRef = useRef(null) // { url, timings, chapter, reciterId }
  const sync = useRef(freshSync()) // idx: last observed timings index (null = unsynced, -1 = intro window)
  const reqId = useRef(0) // guards async loads so rapid reciter/chapter switches never race
  const loadedUrl = useRef('')
  const lastStart = useRef(null)
  const curAyah = useRef(null) // ayah currently shown as playing (survives a paused reciter switch)
  const timer = useRef(null)
  const S = useRef({})
  S.current = { settings, chapters, onAutoAdvance, startPoint }

  const publishAyah = useCallback((ayah) => {
    const tr = trackRef.current
    curAyah.current = ayah
    setUi((u) => (u.ayah === ayah && u.chapter === tr?.chapter ? u : { ...u, chapter: tr?.chapter ?? u.chapter, ayah }))
    if (tr && ayah) progressStore.update((p) => setLastRead(p, { surah: tr.chapter, ayah, via: 'listen' }))
  }, [])

  const publishClock = useCallback((force = false) => {
    const tr = trackRef.current
    if (!audio || !tr) return
    const c = clock.get()
    const idx = sync.current.idx
    const tMs = audio.currentTime * 1000
    const seg = idx != null && idx >= 0 ? tr.timings[idx]?.segments : null
    const word = seg ? findWordIndex(seg, tMs) : 0
    const wordMax = seg?.length ? Math.max(...seg.map((x) => x[0])) : 0
    const dur = Number.isFinite(audio.duration) ? audio.duration : tr.durationMs / 1000
    if (force || word !== c.word || wordMax !== c.wordMax || dur !== c.dur || Math.abs(audio.currentTime - c.t) >= PUBLISH_EVERY_S) {
      clock.set({ t: audio.currentTime, dur, word, wordMax })
    }
  }, [audio, clock])

  const seekMs = useCallback((ms) => { audio.currentTime = ms / 1000 }, [audio])

  // Current ayah is ALWAYS derived from time. `handled` marks the ayah whose end we already
  // processed, `expected` the ayah we anticipate next (so a natural advance keeps range-loop
  // counters while a user seek resets them). This stays correct when ayah windows have gaps.
  const tick = useCallback(() => {
    const tr = trackRef.current
    if (!audio || !tr) return
    if (!tr.timings.length) { publishClock(); return }
    const tMs = audio.currentTime * 1000
    const s = sync.current
    if (tMs < s.lastT - 200) s.handled = null // user dragged backwards: arm the boundary again
    s.lastT = tMs
    const idxT = findAyahIndex(tr.timings, tMs + SEEK_TOL_MS)
    if (idxT !== s.idx) {
      if (idxT !== s.expected) s.plays = 0
      s.idx = idxT; s.handled = null; s.expected = null
      if (idxT >= 0) publishAyah(tr.timings[idxT].ayah)
    }
    const cur = s.idx >= 0 ? tr.timings[s.idx] : null
    if (cur && s.handled !== s.idx && tMs >= cur.to - 80 * (audio.playbackRate || 1)) {
      s.handled = s.idx
      const rep = effectiveRepeat(normalizeRepeat(S.current.settings.repeat), tr.chapter)
      const act = nextOnEnd({ index: s.idx, plays: s.plays }, rep, tr.timings.map((x) => x.ayah))
      progress.mark('listened', tr.chapter, cur.ayah, cur.ayah)
      s.plays = act.plays
      if (act.action === 'replay' || act.action === 'goto') {
        s.idx = act.index; s.handled = null; s.expected = null
        seekMs(tr.timings[act.index].from)
        publishAyah(tr.timings[act.index].ayah)
      } else if (act.action === 'next') s.expected = act.index
      // 'end': last ayah finished -> the file's own 'ended' event takes over
    }
    publishClock()
  }, [audio, publishAyah, publishClock, progress, seekMs])

  const startTick = useCallback(() => { if (!timer.current) timer.current = setInterval(tick, TICK_MS) }, [tick])
  const stopTick = useCallback(() => { clearInterval(timer.current); timer.current = null }, [])

  /** Load chapter audio for a reciter, seek to an ayah, optionally play. Safe against races. */
  const start = useCallback(async (chapter, ayah = 1, { play = true, reciterId } = {}) => {
    if (!audio) return
    const my = ++reqId.current
    const rid = reciterId ?? S.current.settings.reciterId
    lastStart.current = { chapter, ayah, play, reciterId: rid }
    setUi((u) => ({ ...u, chapter, ayah, loading: true, error: null }))
    let tr
    try {
      tr = await fetchTrack(rid, chapter)
    } catch {
      if (my === reqId.current) setUi((u) => ({ ...u, loading: false, playing: false, error: 'audio' }))
      return
    }
    if (my !== reqId.current) return
    trackRef.current = tr
    sync.current = freshSync()
    const idx = Math.max(0, indexOfAyah(tr.timings, ayah))
    const startMs = tr.timings.length ? tr.timings[idx].from : 0
    audio.playbackRate = S.current.settings.speed
    if (loadedUrl.current !== tr.url) {
      loadedUrl.current = tr.url
      audio.src = tr.url
      try {
        await new Promise((resolve, reject) => {
          if (audio.readyState >= 1) return resolve()
          const ok = () => { off(); resolve() }
          const bad = () => { off(); reject(new Error('media')) }
          const off = () => { audio.removeEventListener('loadedmetadata', ok); audio.removeEventListener('error', bad) }
          audio.addEventListener('loadedmetadata', ok)
          audio.addEventListener('error', bad)
        })
      } catch {
        if (my === reqId.current) { loadedUrl.current = ''; setUi((u) => ({ ...u, loading: false, playing: false, error: 'audio' })) }
        return
      }
      if (my !== reqId.current) return
    }
    seekMs(startMs)
    sync.current = freshSync()
    curAyah.current = tr.timings[idx]?.ayah ?? ayah
    setUi((u) => ({ ...u, chapter, ayah: curAyah.current, loading: false, degraded: !tr.timings.length }))
    publishClock(true)
    if (play) {
      try { await audio.play() } catch { if (my === reqId.current) setUi((u) => ({ ...u, playing: false })) }
    }
  }, [audio, publishClock, seekMs])

  const playAyah = useCallback((chapter, ayah) => start(chapter, ayah, { play: true }), [start])

  /** "Repeat this ayah": loop exactly this ayah (range A..A, forever) and play it. */
  const repeatAyah = useCallback((chapter, ayah) => {
    set((s) => ({ repeat: { ...s.repeat, mode: 'range', from: ayah, to: ayah, loops: Infinity, chapter } }))
    return start(chapter, ayah, { play: true })
  }, [set, start])

  const toggle = useCallback(() => {
    if (!audio) return
    const tr = trackRef.current
    if (!tr) {
      const sp = S.current.startPoint
      if (sp) start(sp.chapter, sp.ayah, { play: true })
      return
    }
    if (audio.paused) audio.play().catch(() => {})
    else audio.pause()
  }, [audio, start])

  const seekToIndex = useCallback((i) => {
    const tr = trackRef.current
    if (!tr?.timings[i]) return
    seekMs(tr.timings[i].from)
    sync.current = { ...freshSync(), idx: i, lastT: tr.timings[i].from }
    publishAyah(tr.timings[i].ayah)
    publishClock(true)
  }, [publishAyah, publishClock, seekMs])

  const step = useCallback((delta) => {
    const tr = trackRef.current
    if (!tr || !tr.timings.length || !audio) return
    const idx = Math.max(0, findAyahIndex(tr.timings, audio.currentTime * 1000))
    if (delta < 0 && audio.currentTime * 1000 - tr.timings[idx].from > RESTART_AFTER_MS) return seekToIndex(idx)
    const target = idx + delta
    const playing = !audio.paused
    if (target >= 0 && target < tr.timings.length) return seekToIndex(target)
    const ch = S.current.chapters.find((c) => c.id === tr.chapter + delta)
    if (!ch) return
    start(ch.id, delta > 0 ? 1 : ch.n, { play: playing })
  }, [audio, seekToIndex, start])

  const next = useCallback(() => step(1), [step])
  const prev = useCallback(() => step(-1), [step])
  const seek = useCallback((sec) => { if (audio && trackRef.current) { audio.currentTime = sec; publishClock(true) } }, [audio, publishClock])
  const retry = useCallback(() => { if (lastStart.current) { const { chapter, ayah, play, reciterId } = lastStart.current; loadedUrl.current = ''; start(chapter, ayah, { play, reciterId }) } }, [start])

  // media element events
  useEffect(() => {
    if (!audio) return
    const on = {
      play: () => { setUi((u) => ({ ...u, playing: true })); startTick() },
      pause: () => { if (!audio.ended) setUi((u) => ({ ...u, playing: false })); stopTick(); publishClock(true) },
      waiting: () => setUi((u) => ({ ...u, loading: true })),
      playing: () => setUi((u) => ({ ...u, loading: false })),
      canplay: () => setUi((u) => (u.loading ? { ...u, loading: false } : u)),
      durationchange: () => publishClock(true),
      error: () => { if (audio.getAttribute('src')) setUi((u) => ({ ...u, playing: false, loading: false, error: 'audio' })) },
      ended: () => {
        stopTick()
        const tr = trackRef.current
        setUi((u) => ({ ...u, playing: false }))
        if (!tr) return
        const last = tr.timings.at(-1)
        if (last) progress.mark('listened', tr.chapter, last.ayah, last.ayah)
        const nx = S.current.chapters.find((c) => c.id === tr.chapter + 1)
        if (S.current.settings.autoAdvance && nx) {
          S.current.onAutoAdvance?.(tr.chapter, nx.id)
          start(nx.id, 1, { play: true })
        }
      },
    }
    Object.entries(on).forEach(([k, f]) => audio.addEventListener(k, f))
    return () => { Object.entries(on).forEach(([k, f]) => audio.removeEventListener(k, f)); stopTick() }
  }, [audio, publishClock, progress, start, startTick, stopTick])

  // speed changes apply live
  useEffect(() => { if (audio) { audio.defaultPlaybackRate = settings.speed; audio.playbackRate = settings.speed } }, [audio, settings.speed])

  // switching Qari mid-play: reload the same ayah from the new reciter (stay paused if paused)
  useEffect(() => {
    const tr = trackRef.current
    if (!audio || !tr || tr.reciterId === settings.reciterId) return
    const ayah = curAyah.current ?? 1
    start(tr.chapter, ayah, { play: !audio.paused, reciterId: settings.reciterId })
  }, [audio, settings.reciterId, start])

  // Media Session (lock-screen / headset controls)
  useEffect(() => {
    if (!('mediaSession' in navigator) || ui.chapter == null) return
    const ch = chapters.find((c) => c.id === ui.chapter)
    const r = reciters.list.find((x) => x.id === settings.reciterId)
    try {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: `${ch?.name ?? 'Surah ' + ui.chapter}${ui.ayah ? ` · ayat ${ui.ayah}` : ''}`,
        artist: r?.name ?? 'Quran', album: 'Mushaf Hifz · hifz.my',
      })
      navigator.mediaSession.playbackState = ui.playing ? 'playing' : 'paused'
      const handlers = { play: toggle, pause: toggle, previoustrack: prev, nexttrack: next }
      for (const [k, f] of Object.entries(handlers)) { try { navigator.mediaSession.setActionHandler(k, f) } catch { /* unsupported */ } }
    } catch { /* ignore */ }
  }, [ui.chapter, ui.ayah, ui.playing, chapters, reciters.list, settings.reciterId, toggle, prev, next])

  const value = useMemo(() => ({
    ui, audio, reciters, startPoint, setStartPoint, playAyah, repeatAyah, toggle, next, prev, seek, retry
  }), [ui, audio, reciters, startPoint, playAyah, repeatAyah, toggle, next, prev, seek, retry])

  return (
    <PlayerCtx.Provider value={value}>
      <ClockCtx.Provider value={clock}>{children}</ClockCtx.Provider>
    </PlayerCtx.Provider>
  )
}

export const usePlayer = () => useContext(PlayerCtx)

/** Subscribe to one primitive from the fast clock: useClock((c) => c.word) */
export function useClock(select) {
  const clock = useContext(ClockCtx)
  return useSyncExternalStore(clock.subscribe, () => select(clock.get()))
}
