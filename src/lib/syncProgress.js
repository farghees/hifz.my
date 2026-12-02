// Keeps the local progress store and the server copy in step. Local-first: every failure leaves the local
// document untouched and is retried later; the server only ever receives a merge, never overwrites.
//
//   start()  GET remote -> mergeProgress(local, remote) -> store.replace(merged) -> PUT merged, then watch the store
//   pushes   a change is sent ~3 s after it happens (one timer at a time, so constant playback cannot starve it),
//            immediately on flush() (page hidden), retried with back-off when the network fails
import { mergeProgress } from '../progress.js'
import { ApiError } from './authApi.js'

export const PUSH_DEBOUNCE_MS = 3000
const MAX_RETRY_MS = 60_000

/** Structural equality for plain JSON (key order does not matter). */
export function sameDoc(a, b) {
  if (a === b) return true
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object' || Array.isArray(a) !== Array.isArray(b)) return false
  const ka = Object.keys(a)
  if (ka.length !== Object.keys(b).length) return false
  return ka.every((k) => Object.hasOwn(b, k) && sameDoc(a[k], b[k]))
}

/**
 * @param {object} o
 * @param {{ get(): object, replace(p: object): void, subscribe(l: () => void): () => void }} o.store a progress store
 * @param {{ getProgress(): Promise<object>, putProgress(doc: object, opt?: { keepalive?: boolean }): Promise<object> }} o.api
 * @param {(status: 'syncing' | 'synced' | 'error') => void} [o.onStatus]
 * @param {() => void} [o.onUnauthorized] the server says the session is gone
 */
export function createProgressSync({ store, api, onStatus = () => {}, onUnauthorized = () => {}, debounceMs = PUSH_DEBOUNCE_MS, setTimer = setTimeout, clearTimer = clearTimeout }) {
  let active = false
  let synced = null // the store state the server is known to have (by identity); anything else is unsent
  let adopting = false // true while we write the server's data into the store ourselves
  let timer = null
  let inflight = null
  let failures = 0
  let unsubscribe = () => {}

  const dirty = () => store.get() !== synced

  function adopt(next) {
    if (sameDoc(next, store.get())) return
    adopting = true
    try { store.replace(next) } finally { adopting = false }
  }

  function schedule(ms = debounceMs) {
    if (!active || timer) return
    timer = setTimer(() => { timer = null; void push() }, ms)
  }

  function fail(err) {
    if (err instanceof ApiError && err.status === 401) {
      stop()
      onUnauthorized()
      return
    }
    failures += 1
    onStatus('error')
    schedule(Math.min(debounceMs * 2 ** failures, MAX_RETRY_MS))
  }

  /** PUT the current document and fold the server's merged answer back in. Never throws. */
  function push({ keepalive = false } = {}) {
    if (!active) return Promise.resolve()
    if (inflight) return inflight
    if (timer) { clearTimer(timer); timer = null }
    const sent = store.get()
    onStatus('syncing')
    inflight = api.putProgress(sent, { keepalive })
      .then((remote) => {
        if (!active) return
        const cur = store.get()
        adopt(mergeProgress(cur, remote)) // pulls in what other devices did
        if (cur === sent) synced = store.get() // nothing changed while the request was out
        failures = 0
        onStatus('synced')
      })
      .catch(fail)
      .finally(() => {
        inflight = null
        if (active && dirty() && !timer && failures === 0) schedule()
      })
    return inflight
  }

  return {
    /** First sync (also used right after login). Resolves once done; failures are reported through onStatus. */
    async start() {
      active = true
      onStatus('syncing')
      try {
        const remote = await api.getProgress()
        if (!active) return
        adopt(mergeProgress(store.get(), remote))
      } catch (err) {
        fail(err)
        if (!active) return
      }
      unsubscribe = store.subscribe(() => { if (!adopting && dirty()) schedule() })
      if (failures === 0) await push()
    },
    /** Send pending changes now (page hidden / before sign-out). */
    async flush(opts) {
      if (inflight) await inflight
      if (active && dirty()) await push(opts)
    },
    stop,
  }

  function stop() {
    active = false
    unsubscribe()
    unsubscribe = () => {}
    if (timer) clearTimer(timer)
    timer = null
  }
}
