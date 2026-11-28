import { readJson, safeStorage, writeJson } from './storage.js'

/** Tiny observable, debounced-persisting document store (React useSyncExternalStore compatible). */
export function createDocStore({ key, sanitize, storage = safeStorage(), debounceMs = 400 }) {
  let state = sanitize(readJson(key, null, storage))
  const listeners = new Set()
  let timer = null
  const flush = () => { clearTimeout(timer); timer = null; writeJson(key, state, storage) }
  const set = (next) => {
    if (next === state) return
    state = next
    listeners.forEach((l) => l())
    clearTimeout(timer)
    timer = setTimeout(flush, debounceMs)
  }
  return {
    get: () => state,
    update: (fn) => set(fn(state)),
    replace: (doc) => set(sanitize(doc)),
    subscribe: (l) => { listeners.add(l); return () => listeners.delete(l) },
    flush,
  }
}
