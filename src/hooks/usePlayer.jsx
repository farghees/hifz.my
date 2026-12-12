// Chapter-audio player with verse-timing sync.
//  - ONE <audio> element per app; one MP3 per chapter+reciter; ayat are windows [from,to] in it.
//  - Engine state lives in refs (read by event handlers/timers, never stale closures);
//    React state only carries what the UI renders.
//  - A 50 ms tick finds the current ayah from currentTime, runs the repeat state machine at ayah
//    boundaries and publishes fast-changing values (time, word) through an external clock store
//    so only the progress bar and the active ayah re-render, not the whole verse list.
//  - Playlist mode plays ITEMS (a whole surah, or an excerpt = ayat from..to of one surah). The current
//    item lives in a ref (engine handlers read it) mirrored into state (UI). An excerpt ends via the
//    pure stepSync 'rangeEnd' effect and hands over to the next item (lib/playlistLogic.js).
//  - An "intro" (the reciter's Bismillah before a surah: a self-hosted pre-trimmed clip, lib/bismillahClips.js, else a timed cut
//    of their chapter-1 file, lib/bismillah.js) plays on a SECOND <audio> element while the
//    chapter file loads and seeks to ayah 1 on the first, then the chapter file takes over (one play() call, no gap).
//    While it runs ui.intro is set, ui.ayah is null (no ayah highlighted) and the chapter is the surah's.
//    The same mechanism plays the Ta'awwudh before a playlist excerpt that starts after ayah 1 (lib/intro.js).
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { fetchTrack } from '../lib/api.js'
import { artwork } from '../lib/artwork.js'
import { bismillahSource, decideBismillah } from '../lib/bismillah.js'
import { createManifestLoader, staticClipFor } from '../lib/bismillahClips.js'
import { planIntro, taawwudhClip } from '../lib/intro.js'
import { useT } from '../i18n/I18nContext.jsx'
import { isRange, itemShort } from '../lib/playlistItems.js'
import { buildOrder, decideAfterEnded, itemContaining, positionIn, stepOrder } from '../lib/playlistLogic.js'
import { effectiveRepeat, normalizeRepeat } from '../lib/repeat.js'
import { freshSync, stepSync } from '../lib/sync.js'
import { findAyahIndex, findWordIndex, indexOfAyah } from '../lib/timing.js'
import { useChapters } from './useData.jsx'
import { progressStore, useProgressActions } from './useProgress.js'
import { usePlaylist } from './usePlaylist.js'
import { useReciters } from './useReciters.js'
import { useSettings } from './useSettings.jsx'
import { playlistStore } from './usePlaylist.js'
import { setLastRead } from '../progress.js'

const playlistStoreGet = () => playlistStore.get()

const BASE = import.meta.env.BASE_URL
const bismillahClips = createManifestLoader(undefined, BASE) // self-hosted pre-trimmed Bismillah clips (lib/bismillahClips.js)
const TICK_MS = 50
const PUBLISH_EVERY_S = 0.25
const RESTART_AFTER_MS = 2500 // "previous" restarts the ayah if it has been playing longer than this

function createClock() {
  let s = { t: 0, dur: 0, word: 0, wordMax: 0, ch: 0, ayah: 0, from: 0, to: 0 } // ch/ayah/from/to (ms): the ayah window being played, for the tajweed preview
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
  const t = useT()
  const { chapters } = useChapters()
  const reciters = useReciters()
  const progress = useProgressActions()
  const playlist = usePlaylist()

  const [audio] = useState(() => (typeof Audio === 'undefined' ? null : new Audio()))
  const clock = useMemo(createClock, [])
  const [pre] = useState(() => (typeof Audio === 'undefined' ? null : new Audio())) // intro clips (created after `audio`)
  const [ui, setUi] = useState({ chapter: null, ayah: null, playing: false, loading: false, error: null, degraded: false, intro: null })
  const [plMode, setPlMode] = useState(false) // playing through the playlist ("Senarai Main")
  const [order, setOrder] = useState([]) // play order (items) for playlist mode (shuffled when shuffle is on)
  const [curItem, setCurItemState] = useState(null) // the playlist item being played (null outside playlist mode)
  const [startPoint, setStartPoint] = useState(null) // where an idle "play" begins (registered by the reader)

  const trackRef = useRef(null) // { url, timings, chapter, reciterId }
  const sync = useRef(freshSync()) // idx: last observed timings index (null = unsynced, -1 = intro window)
  const reqId = useRef(0) // guards async loads so rapid reciter/chapter switches never race
  const loadedUrl = useRef('')
  const lastStart = useRef(null)
  const curAyah = useRef(null) // ayah currently shown as playing (survives a paused reciter switch)
  const timer = useRef(null)
  const introRef = useRef({ active: false, kind: null, stop: Infinity }) // the running intro clip, if any
  const introTimer = useRef(null)
  const preUrl = useRef('') // url loaded in the intro element
  const handOverRef = useRef(null) // set below: intro finished -> the chapter file plays
  const orderFresh = useRef(false)
  const curItemRef = useRef(null)
  const advanceRef = useRef(null) // set below: the range-end hand-over (tick is defined before start)
  const S = useRef({})
  S.current = { settings, chapters, onAutoAdvance, startPoint, plMode, order, plRepeat: playlist.repeat }

  const setCur = useCallback((item) => { curItemRef.current = item; setCurItemState(item) }, [])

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
    const win = idx != null && idx >= 0 ? tr.timings[idx] : null
    const seg = win?.segments
    const word = seg ? findWordIndex(seg, tMs) : 0
    const wordMax = seg?.length ? Math.max(...seg.map((x) => x[0])) : 0
    const dur = Number.isFinite(audio.duration) ? audio.duration : tr.durationMs / 1000
    if (force || word !== c.word || wordMax !== c.wordMax || dur !== c.dur || Math.abs(audio.currentTime - c.t) >= PUBLISH_EVERY_S) {
      clock.set({ t: audio.currentTime, dur, word, wordMax, ch: tr.chapter, ayah: win?.ayah ?? 0, from: win?.from ?? 0, to: win?.to ?? 0 })
    }
  }, [audio, clock])

  const seekMs = useCallback((ms) => { audio.currentTime = ms / 1000 }, [audio])

  /** Is audio audibly playing right now (the intro clip while one runs, else the chapter file)? */
  const playingNow = useCallback(() => (introRef.current.active ? !pre.paused : Boolean(audio) && !audio.paused), [audio, pre])

  /** Stop a running intro clip (no hand-over). Returns true when one was running. */
  const endIntro = useCallback(() => {
    const it = introRef.current
    if (!it.active) return false
    it.active = false
    clearInterval(introTimer.current)
    introTimer.current = null
    pre?.pause()
    setUi((u) => ({ ...u, intro: null, ayah: curAyah.current }))
    return true
  }, [pre])

  /** Intro finished (or was skipped): the chapter file, already loaded and seeked, plays on. */
  handOverRef.current = () => {
    if (!endIntro()) return
    audio.play().catch(() => setUi((u) => ({ ...u, playing: false })))
  }

  const watchIntro = useCallback(() => {
    clearInterval(introTimer.current)
    introTimer.current = null
    if (!Number.isFinite(introRef.current.stop)) return // a whole file (self-hosted Bismillah, Ta'awwudh) ends by itself ('ended' hands over): no stop timer
    introTimer.current = setInterval(() => {
      const it = introRef.current
      if (it.active && pre.currentTime * 1000 >= it.stop) handOverRef.current()
    }, 25)
  }, [pre])

  // The decision logic lives in lib/sync.js (pure + unit tested); this only applies its effects.
  const tick = useCallback(() => {
    const tr = trackRef.current
    if (!audio || !tr || introRef.current.active) return // the chapter file is parked while an intro clip plays: nothing is lit
    if (!tr.timings.length) { publishClock(); return }
    const rep = effectiveRepeat(normalizeRepeat(S.current.settings.repeat), tr.chapter)
    const item = curItemRef.current
    const stopAfter = S.current.plMode && isRange(item) && item.surah === tr.chapter ? item.to : null
    const { state, effects } = stepSync(sync.current, audio.currentTime * 1000, tr.timings, rep, audio.playbackRate || 1, stopAfter)
    sync.current = state
    for (const e of effects) {
      if (e.type === 'seek') seekMs(e.ms)
      else if (e.type === 'ayah') publishAyah(e.ayah)
      else if (e.type === 'listened') progress.mark('listened', tr.chapter, e.ayah, e.ayah)
      else if (e.type === 'rangeEnd') advanceRef.current?.()
    }
    publishClock(effects.length > 0)
  }, [audio, publishAyah, publishClock, progress, seekMs])

  const startTick = useCallback(() => { if (!timer.current) timer.current = setInterval(tick, TICK_MS) }, [tick])
  const stopTick = useCallback(() => { clearInterval(timer.current); timer.current = null }, [])

  /** Load an intro clip into the second element and seek to its start. Resolves false when it cannot be loaded (-> skip it). */
  const prepareIntro = useCallback(async (url, clip) => {
    try {
      if (preUrl.current !== url) {
        preUrl.current = url
        pre.src = url
      }
      await new Promise((resolve, reject) => {
        if (pre.readyState >= 1) return resolve()
        const ok = () => { off(); resolve() }
        const bad = () => { off(); reject(new Error('media')) }
        const off = () => { pre.removeEventListener('loadedmetadata', ok); pre.removeEventListener('error', bad) }
        pre.addEventListener('loadedmetadata', ok)
        pre.addEventListener('error', bad)
      })
      pre.playbackRate = S.current.settings.speed
      pre.currentTime = clip.from / 1000
      return true
    } catch {
      preUrl.current = ''
      return false
    }
  }, [pre])

  /** Load chapter audio for a reciter, seek to an ayah, optionally play. Safe against races. */
  const start = useCallback(async (chapter, ayah = 1, { play = true, reciterId, bismillah = true, excerpt = false } = {}) => {
    if (!audio) return
    const my = ++reqId.current
    endIntro()
    const rid = reciterId ?? S.current.settings.reciterId
    lastStart.current = { chapter, ayah, play, reciterId: rid, bismillah, excerpt }
    const st = S.current.settings
    const kind = planIntro({ bismillahOn: st.reciteBismillah, taawwudhOn: st.reciteTaawwudh, chapter, ayah, play, excerpt, bismillah })
    setUi((u) => ({ ...u, chapter, ayah: kind ? null : ayah, loading: true, error: null, intro: null })) // no ayah lit while an intro is due
    let tr
    let ch1 = null
    let manifest = {}
    try {
      // the reciter's chapter-1 timings (their timed Bismillah cut, also the fallback) and the self-hosted clips' manifest
      // load in parallel; a failure of either only means that source of the Bismillah is missing (the manifest never rejects)
      ;[tr, ch1, manifest] = await Promise.all([fetchTrack(rid, chapter), kind === 'bismillah' ? fetchTrack(bismillahSource(rid), 1).catch(() => null) : null, kind === 'bismillah' ? bismillahClips.load() : {}])
    } catch {
      if (my === reqId.current) setUi((u) => ({ ...u, loading: false, playing: false, error: 'audio' }))
      return
    }
    if (my !== reqId.current) return
    trackRef.current = tr
    sync.current = freshSync()
    // what to play first: the reciter's self-hosted Bismillah clip, else their Bismillah cut from the chapter-1 file, or a whole Ta'awwudh clip
    let decision = { play: false }
    let introUrl = null
    if (kind === 'bismillah') {
      decision = decideBismillah({ want: true, ch1Timings: ch1?.timings ?? [], surahTimings: tr.timings, staticClip: staticClipFor(manifest, rid, BASE) })
      introUrl = decision.url ?? ch1?.url
    } else if (kind === 'taawwudh') { decision = { play: true, clip: { from: 0, to: Infinity } }; introUrl = taawwudhClip(rid).url }
    let introReady = decision.play ? prepareIntro(introUrl, decision.clip) : Promise.resolve(false) // loads while the chapter file does
    if (decision.source === 'static') {
      // the self-hosted clip would not load (file missing from this deploy, network): the timed cut from the chapter-1 file instead
      introReady = introReady.then((ok) => {
        if (ok) return true
        const timed = decideBismillah({ want: true, ch1Timings: ch1?.timings ?? [], surahTimings: tr.timings })
        if (!timed.play || !ch1?.url) return false
        decision = timed
        return prepareIntro(ch1.url, timed.clip)
      })
    }
    const idx = Math.max(0, indexOfAyah(tr.timings, ayah))
    // the first ayah starts at 0 so the bismillah / ta'awwuz that precedes it in the file is heard
    const startMs = tr.timings.length && idx > 0 ? tr.timings[idx].from : 0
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
    const intro = await introReady
    if (my !== reqId.current) return
    setUi((u) => ({ ...u, chapter, ayah: intro ? null : curAyah.current, loading: false, degraded: !tr.timings.length, intro: intro ? kind : null }))
    publishClock(true)
    if (play && intro) {
      introRef.current = { active: true, kind, stop: decision.clip.to }
      setUi((u) => ({ ...u, playing: true }))
      try { await pre.play(); watchIntro() } catch { handOverRef.current() }
    } else if (play) {
      try { await audio.play() } catch { if (my === reqId.current) setUi((u) => ({ ...u, playing: false })) }
    }
  }, [audio, pre, endIntro, prepareIntro, watchIntro, publishClock, seekMs])

  /** Playlist mode: make the item that covers (chapter, ayah) current, or leave playlist mode if none does. */
  const followItem = useCallback((chapter, ayah) => {
    if (!S.current.plMode) return
    const it = itemContaining(S.current.order, chapter, ayah, curItemRef.current?.id)
    if (it) { setCur(it); return }
    S.current.plMode = false
    setPlMode(false)
    setCur(null)
  }, [setCur])

  const playAyah = useCallback((chapter, ayah) => {
    followItem(chapter, ayah)
    return start(chapter, ayah, { play: true })
  }, [followItem, start])

  /** Switch to a playlist item: an excerpt starts at its first ayah, a surah at the top. `auto` = moved on its own (page follows). */
  const goItem = useCallback((item, { play = true, auto = false } = {}) => {
    const from = trackRef.current?.chapter
    setCur(item)
    if (auto && from != null && from !== item.surah) S.current.onAutoAdvance?.(from, item.surah, item)
    return start(item.surah, isRange(item) ? item.from : 1, { play, excerpt: isRange(item) })
  }, [setCur, start])

  /** "Main semua": play the playlist from the item with id `startId` (or its first / a random one when shuffled). */
  const playPlaylist = useCallback((startId = null) => {
    const pl = playlistStoreGet()
    const first = startId != null ? pl.items.find((i) => i.id === startId) : pl.shuffle ? pl.items[Math.floor(Math.random() * pl.items.length)] : pl.items[0]
    if (!first) return
    const o = buildOrder(pl.items, { shuffle: pl.shuffle, current: first.id })
    setOrder(o)
    S.current.order = o
    orderFresh.current = true // the order above is already right; don't reshuffle in the sync effect
    setPlMode(true)
    S.current.plMode = true
    return goItem(first)
  }, [goItem])

  /** Previous / next item in the playlist order. */
  const skipItem = useCallback((delta) => {
    const { order: o, plRepeat } = S.current
    const item = stepOrder(o, curItemRef.current?.id, delta, plRepeat)
    if (item) goItem(item, { play: playingNow(), auto: true })
  }, [playingNow, goItem])

  // An excerpt reached the end of its last ayah: pause FIRST (nothing keeps playing into the next ayah
  // while the next item loads, and the element can never fire a second 'ended'), then hand over.
  advanceRef.current = () => {
    if (!S.current.plMode) return
    audio?.pause()
    const d = decideAfterEnded({ playlistMode: true, order: S.current.order, currentId: curItemRef.current?.id, repeat: S.current.plRepeat })
    if (d.type === 'item') goItem(d.item, { play: true, auto: true })
  }

  /** "Repeat this ayah": loop exactly this ayah (range A..A, forever) and play it. */
  const repeatAyah = useCallback((chapter, ayah) => {
    followItem(chapter, ayah)
    set((s) => ({ repeat: { ...s.repeat, mode: 'range', from: ayah, to: ayah, loops: Infinity, chapter } }))
    return start(chapter, ayah, { play: true, bismillah: false }) // a loop on one ayah never re-recites the Bismillah
  }, [set, start, followItem])

  const toggle = useCallback(() => {
    if (!audio) return
    const tr = trackRef.current
    if (!tr) {
      const sp = S.current.startPoint
      if (sp) start(sp.chapter, sp.ayah, { play: true })
      return
    }
    if (introRef.current.active) { // pause / resume the intro clip
      if (pre.paused) { pre.play().catch(() => {}); watchIntro(); setUi((u) => ({ ...u, playing: true })) }
      else { pre.pause(); clearInterval(introTimer.current); introTimer.current = null; setUi((u) => ({ ...u, playing: false })) }
      return
    }
    if (audio.paused) audio.play().catch(() => {})
    else audio.pause()
  }, [audio, pre, watchIntro, start])

  const seekToIndex = useCallback((i) => {
    const tr = trackRef.current
    if (!tr?.timings[i]) return
    seekMs(tr.timings[i].from)
    sync.current = { ...freshSync(), idx: i, lastT: tr.timings[i].from }
    publishAyah(tr.timings[i].ayah)
    publishClock(true)
    if (introRef.current.active) handOverRef.current() // jumping to an ayah skips the intro and plays the chapter on
  }, [publishAyah, publishClock, seekMs])

  const step = useCallback((delta) => {
    const tr = trackRef.current
    if (!tr || !tr.timings.length || !audio) return
    const idx = Math.max(0, findAyahIndex(tr.timings, audio.currentTime * 1000))
    if (delta < 0 && audio.currentTime * 1000 - tr.timings[idx].from > RESTART_AFTER_MS) return seekToIndex(idx)
    const target = idx + delta
    const playing = playingNow()
    if (target >= 0 && target < tr.timings.length) return seekToIndex(target)
    const ch = S.current.chapters.find((c) => c.id === tr.chapter + delta)
    if (!ch) return
    start(ch.id, delta > 0 ? 1 : ch.n, { play: playing })
  }, [audio, playingNow, seekToIndex, start])

  const next = useCallback(() => step(1), [step])
  const prev = useCallback(() => step(-1), [step])
  const seek = useCallback((sec) => {
    if (!audio || !trackRef.current) return
    audio.currentTime = sec
    publishClock(true)
    if (introRef.current.active) handOverRef.current()
  }, [audio, publishClock])
  const retry = useCallback(() => { if (lastStart.current) { const { chapter, ayah, play, reciterId, bismillah, excerpt } = lastStart.current; loadedUrl.current = ''; start(chapter, ayah, { play, reciterId, bismillah, excerpt }) } }, [start])

  // media element events
  useEffect(() => {
    if (!audio) return
    const on = {
      play: () => { setUi((u) => ({ ...u, playing: true })); startTick() },
      pause: () => { if (introRef.current.active) return; if (!audio.ended) setUi((u) => ({ ...u, playing: false })); stopTick(); publishClock(true) },
      waiting: () => setUi((u) => ({ ...u, loading: true })),
      playing: () => setUi((u) => ({ ...u, loading: false })),
      canplay: () => setUi((u) => (u.loading ? { ...u, loading: false } : u)),
      durationchange: () => publishClock(true),
      error: () => { if (audio.getAttribute('src')) setUi((u) => ({ ...u, playing: false, loading: false, error: 'audio' })) },
      // a media event (not a timer): keeps ending excerpts on time when the tab is throttled / the screen is locked
      timeupdate: () => { if (S.current.plMode && isRange(curItemRef.current)) tick() },
      ended: () => {
        stopTick()
        const tr = trackRef.current
        setUi((u) => ({ ...u, playing: false }))
        if (!tr) return
        const last = tr.timings.at(-1)
        if (last) progress.mark('listened', tr.chapter, last.ayah, last.ayah)
        // advance on the media element's own 'ended' event (works with the screen locked; no timers)
        const d = decideAfterEnded({ playlistMode: S.current.plMode, order: S.current.order, currentId: curItemRef.current?.id, current: tr.chapter, repeat: S.current.plRepeat, autoAdvance: S.current.settings.autoAdvance })
        if (d.type === 'item') goItem(d.item, { play: true, auto: true })
        else if (d.type === 'chapter') {
          S.current.onAutoAdvance?.(tr.chapter, d.id)
          start(d.id, 1, { play: true })
        }
      },
    }
    Object.entries(on).forEach(([k, f]) => audio.addEventListener(k, f))
    return () => { Object.entries(on).forEach(([k, f]) => audio.removeEventListener(k, f)); stopTick() }
  }, [audio, publishClock, progress, start, goItem, tick, startTick, stopTick])

  // intro clip element: end of clip (or a load error) hands over to the chapter file; timeupdate backs up the 25 ms timer
  useEffect(() => {
    if (!pre) return
    const done = () => handOverRef.current()
    const check = () => { const it = introRef.current; if (it.active && !pre.paused && pre.currentTime * 1000 >= it.stop) done() }
    pre.addEventListener('ended', done)
    pre.addEventListener('error', done)
    pre.addEventListener('timeupdate', check)
    return () => { pre.removeEventListener('ended', done); pre.removeEventListener('error', done); pre.removeEventListener('timeupdate', check); clearInterval(introTimer.current) }
  }, [pre])

  // speed changes apply live
  useEffect(() => { if (audio) { audio.defaultPlaybackRate = settings.speed; audio.playbackRate = settings.speed } if (pre) pre.playbackRate = settings.speed }, [audio, pre, settings.speed])

  // switching Qari mid-play: reload the same ayah from the new reciter (stay paused if paused)
  useEffect(() => {
    const tr = trackRef.current
    if (!audio || !tr || tr.reciterId === settings.reciterId) return
    const ayah = curAyah.current ?? 1
    start(tr.chapter, ayah, { play: playingNow(), reciterId: settings.reciterId, bismillah: false }) // bismillah:false also silences the Ta'awwudh: a restart, not a new start
  }, [audio, settings.reciterId, start, playingNow])

  // keep the play order in sync with edits to the playlist / the shuffle flag while in playlist mode
  useEffect(() => {
    if (!plMode) return
    if (orderFresh.current) { orderFresh.current = false; return }
    if (!playlist.items.length) { setPlMode(false); setCur(null); setOrder([]); return }
    setOrder(buildOrder(playlist.items, { shuffle: playlist.shuffle, current: curItemRef.current?.id ?? playlist.items[0].id }))
  }, [plMode, playlist.items, playlist.shuffle, setCur])

  // warm the next surah's track metadata so the hand-over on 'ended' needs no network round trip
  useEffect(() => {
    if (ui.chapter == null) return
    const nx = plMode ? stepOrder(order, curItem?.id, 1, playlist.repeat)?.surah ?? null : settings.autoAdvance && ui.chapter < 114 ? ui.chapter + 1 : null
    if (nx != null) fetchTrack(settings.reciterId, nx).catch(() => {})
    // ...and the reciter's chapter-1 timings (their Bismillah), so a surah can open with it without a round trip
    if (settings.reciteBismillah) { bismillahClips.load(); fetchTrack(bismillahSource(settings.reciterId), 1).catch(() => {}) } // (the timings are the fallback if the clip does not load)
  }, [ui.chapter, plMode, curItem, order, playlist.repeat, settings.autoAdvance, settings.reciterId, settings.reciteBismillah])

  // preload the Ta'awwudh clip while the current item plays, when the NEXT item is an excerpt that starts after ayah 1
  useEffect(() => {
    if (!pre || !plMode || !ui.playing || ui.loading || ui.intro || !settings.reciteTaawwudh) return
    const nxt = stepOrder(order, curItem?.id, 1, playlist.repeat)
    if (!isRange(nxt) || nxt.from <= 1 || introRef.current.active) return
    const url = taawwudhClip(settings.reciterId).url
    if (preUrl.current === url) return
    preUrl.current = url
    pre.preload = 'auto'
    pre.src = url
  }, [pre, plMode, ui.playing, ui.loading, ui.intro, order, curItem, playlist.repeat, settings.reciteTaawwudh, settings.reciterId])

  // Media Session (lock-screen / headset controls)
  useEffect(() => {
    if (!('mediaSession' in navigator) || ui.chapter == null) return
    const ch = chapters.find((c) => c.id === ui.chapter)
    const r = reciters.list.find((x) => x.id === settings.reciterId)
    try {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: plMode && isRange(curItem) ? itemShort(curItem, ch?.name ?? 'Surah ' + curItem.surah) : ui.ayah ? t('media.titleAyah', { name: ch?.name ?? 'Surah ' + ui.chapter, n: ui.ayah }) : (ch?.name ?? 'Surah ' + ui.chapter),
        artist: r?.name ?? 'Quran', album: t(plMode ? 'media.albumPlaylist' : 'media.album'), artwork: artwork(),
      })
      navigator.mediaSession.playbackState = ui.playing ? 'playing' : 'paused'
      const handlers = { play: toggle, pause: toggle, previoustrack: plMode ? () => skipItem(-1) : prev, nexttrack: plMode ? () => skipItem(1) : next }
      for (const [k, f] of Object.entries(handlers)) { try { navigator.mediaSession.setActionHandler(k, f) } catch { /* unsupported */ } }
    } catch { /* ignore */ }
  }, [ui.chapter, ui.ayah, ui.playing, chapters, reciters.list, settings.reciterId, plMode, curItem, skipItem, toggle, prev, next, t])

  const value = useMemo(() => ({
    ui, audio, reciters, startPoint, setStartPoint, playAyah, repeatAyah, toggle, next, prev, seek, retry,
    plMode, plItem: plMode ? curItem : null, playPlaylist, skipItem, plPosition: plMode && curItem ? positionIn(order, curItem.id) : null,
  }), [ui, audio, reciters, startPoint, playAyah, repeatAyah, toggle, next, prev, seek, retry, plMode, curItem, playPlaylist, skipItem, order])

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
