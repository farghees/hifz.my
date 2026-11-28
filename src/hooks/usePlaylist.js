import { useMemo, useSyncExternalStore } from 'react'
import { rangeItem, surahItem } from '../lib/playlistItems.js'
import { addItems, clearItems, createPlaylistStore, dismissStarter, moveItem, removeItem, setRepeat, setShuffle, toggleSurah } from '../playlist.js'

export const playlistStore = createPlaylistStore()
if (typeof window !== 'undefined') {
  window.addEventListener('pagehide', () => playlistStore.flush())
  document.addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && playlistStore.flush())
}

export const usePlaylist = () => useSyncExternalStore(playlistStore.subscribe, playlistStore.get)

const u = (fn) => (...args) => playlistStore.update((p) => fn(p, ...args))
const actions = {
  toggle: u(toggleSurah), // heart: whole surah in / out
  addSurahs: u((p, ids) => addItems(p, ids.map(surahItem))),
  /** Add an excerpt; resolves false when that exact excerpt was already in the list. */
  addRange: (surah, from, to) => {
    const before = playlistStore.get()
    playlistStore.update((p) => addItems(p, [rangeItem(surah, from, to)]))
    return playlistStore.get() !== before
  },
  remove: u(removeItem),
  move: u(moveItem),
  clear: u(clearItems),
  setRepeat: u(setRepeat),
  setShuffle: u(setShuffle),
  dismissStarter: u(dismissStarter),
}
export const usePlaylistActions = () => useMemo(() => actions, [])
