import { useMemo, useSyncExternalStore } from 'react'
import { STARTER } from '../lib/playlistLogic.js'
import { rangeItem, surahItem } from '../lib/playlistItems.js'
import { addItems, clearItems, createPlaylistStore, dismissStarter, moveItem, removeItem, setRepeat, setShuffle, toggleSurah } from '../playlist.js'

export const playlistStore = createPlaylistStore()
if (typeof window !== 'undefined') {
  window.addEventListener('pagehide', () => playlistStore.flush())
  document.addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && playlistStore.flush())
}

export const usePlaylist = () => useSyncExternalStore(playlistStore.subscribe, playlistStore.get)

const u = (fn) => (...args) => playlistStore.update((p) => fn(p, ...args))
// Exported for tests. Actions that take no argument ignore any: a button wired as onClick={act.dismissStarter} would
// otherwise hand the click event to the pure function as its `now` (updatedAt = a DOM event: not JSON-serialisable,
// so the list could be neither saved nor synced).
export const playlistActions = {
  toggle: u(toggleSurah), // heart: whole surah in / out
  addSurahs: u((p, ids) => addItems(p, ids.map(surahItem))),
  /** Accept the suggested starter. Only onto an EMPTY list (a stale card can never add to, duplicate into or revive items of a real one). */
  addStarter: () => playlistStore.update((p) => (p.items.length ? p : addItems(p, STARTER))),
  /** Add an excerpt; resolves false when that exact excerpt was already in the list. */
  addRange: (surah, from, to) => {
    const before = playlistStore.get()
    playlistStore.update((p) => addItems(p, [rangeItem(surah, from, to)]))
    return playlistStore.get() !== before
  },
  remove: u(removeItem),
  move: u(moveItem),
  clear: () => playlistStore.update((p) => clearItems(p)),
  setRepeat: u(setRepeat),
  setShuffle: u(setShuffle),
  dismissStarter: () => playlistStore.update((p) => dismissStarter(p)),
}
export const usePlaylistActions = () => useMemo(() => playlistActions, [])
