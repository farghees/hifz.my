// One shared <audio> for single-word clips (tap a word to hear it) plus a tiny external store saying which word is sounding.
// The element is created on the first tap (never at start-up): a page that never uses the feature pays nothing, and the main
// player's own <audio> stays the first one created (the e2e helpers look at the first element that has a src).
// store state: { s, n, w } of the sounding word (w = 1-based index in the verse's displayed words) or IDLE.
export const IDLE = Object.freeze({ s: 0, n: 0, w: 0 })

export function createWordPlayer({ createAudio = () => new Audio() } = {}) {
  let audio = null
  let state = IDLE
  let token = 0 // bumped by every play() / stop(): an event of an older clip is ignored
  const subs = new Set()
  const set = (next) => {
    if (next.s === state.s && next.n === state.n && next.w === state.w) return
    state = next
    subs.forEach((f) => f())
  }

  /**
   * Play one clip. `onEnd(ok)` runs once when the clip finishes (ok = true), fails to load/play (false), or is cut off by
   * another play() / stop() (never called then). Returns a promise that settles when playback has started or failed.
   */
  async function play({ s, n, w, url, onEnd }) {
    const mine = ++token
    audio ??= createAudio()
    audio.pause()
    set({ s, n, w })
    const finish = (ok) => {
      if (token !== mine) return
      audio.onended = audio.onerror = null
      set(IDLE)
      onEnd?.(ok)
    }
    audio.onended = () => finish(true)
    audio.onerror = () => finish(false)
    audio.src = url
    try {
      await audio.play()
    } catch {
      finish(false)
    }
  }

  function stop() {
    token++
    if (audio) { audio.onended = audio.onerror = null; audio.pause() }
    set(IDLE)
  }

  return {
    play,
    stop,
    get: () => state,
    subscribe: (f) => { subs.add(f); return () => subs.delete(f) },
    isActive: () => state !== IDLE,
  }
}

/** The app-wide player (created lazily by the first import use; the <audio> itself only on the first tap). */
export const wordPlayer = createWordPlayer()
