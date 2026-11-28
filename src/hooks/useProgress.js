import { useMemo, useSyncExternalStore } from 'react'
import { createProgressStore, markAyahs, setBookmark, setLastRead, setMemorised, toggleBookmark } from '../progress.js'

// One shared store for the whole app (single localStorage document, see src/progress.js).
export const progressStore = createProgressStore()
if (typeof window !== 'undefined') {
  window.addEventListener('pagehide', () => progressStore.flush())
  document.addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && progressStore.flush())
}

export const useProgress = () => useSyncExternalStore(progressStore.subscribe, progressStore.get)

const actions = {
  mark: (kind, s, from, to) => progressStore.update((p) => markAyahs(p, kind, s, from, to)),
  last: (s, ayah, via) => progressStore.update((p) => setLastRead(p, { surah: s, ayah, via })),
  bookmark: (s, ayah) => progressStore.update((p) => toggleBookmark(p, s, ayah)),
  /** Save the excerpt from..to as one bookmark. Resolves false when it already existed. */
  bookmarkRange: (s, from, to) => {
    const before = progressStore.get()
    progressStore.update((p) => setBookmark(p, s, from, to, true))
    return progressStore.get() !== before
  },
  memorise: (s, from, to, value) => progressStore.update((p) => setMemorised(p, s, from, to, value)),
}

/** Module-level action creators: identity never changes, so memoised rows never re-render for them. */
export const useProgressActions = () => useMemo(() => actions, [])
