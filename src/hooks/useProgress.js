import { useMemo, useSyncExternalStore } from 'react'
import { createProgressStore, markAyahs, setLastRead, setMemorised, toggleBookmark } from '../progress.js'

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
  memorise: (s, from, to, value) => progressStore.update((p) => setMemorised(p, s, from, to, value)),
}

/** Module-level action creators: identity never changes, so memoised rows never re-render for them. */
export const useProgressActions = () => useMemo(() => actions, [])
