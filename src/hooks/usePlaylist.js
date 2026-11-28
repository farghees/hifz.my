import { useMemo, useSyncExternalStore } from 'react'
import { addItems, clearItems, createPlaylistStore, dismissStarter, moveItem, removeItem, setRepeat, setShuffle, toggleItem } from '../playlist.js'

export const playlistStore = createPlaylistStore()
if (typeof window !== 'undefined') {
  window.addEventListener('pagehide', () => playlistStore.flush())
  document.addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && playlistStore.flush())
}

export const usePlaylist = () => useSyncExternalStore(playlistStore.subscribe, playlistStore.get)

const u = (fn) => (...args) => playlistStore.update((p) => fn(p, ...args))
const actions = {
  toggle: u(toggleItem),
  add: u((p, ids) => addItems(p, ids)),
  remove: u(removeItem),
  move: u(moveItem),
  clear: u(clearItems),
  setRepeat: u(setRepeat),
  setShuffle: u(setShuffle),
  dismissStarter: u(dismissStarter),
}
export const usePlaylistActions = () => useMemo(() => actions, [])
