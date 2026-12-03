// Keeps a local document store (progress, playlist) and its server copy in step. Local-first: every failure
// leaves the local document untouched and is retried later; the server only ever receives a merge.
// createDocSync is document-agnostic (store + merge + get/put); createProgressSync binds it to progress,
// syncPlaylist.js binds it to the playlist.
//
//   start()  GET remote -> merge(local, remote) -> store.replace(merged) -> PUT merged, then watch the store
//            (with `ownership`, how the local copy is merged depends on who owns it, see below; nothing is PUT before
//            that first merge has happened, so a copy is never pushed to an account under the wrong rule)
//   pushes   a change is sent ~3 s after it happens (one timer at a time, so constant playback cannot starve it),
//            immediately on flush() (page hidden), retried with back-off when the network fails
//   refresh() GET remote -> merge -> adopt, for when a long-hidden tab becomes visible again (at most once per 30 s)
import { emptyProgress, mergeProgress } from '../progress.js'
import { ApiError } from './authApi.js'
import { GUEST, ownerMode, writeOwner } from './owner.js'

export const PUSH_DEBOUNCE_MS = 3000
export const REFRESH_MIN_INTERVAL_MS = 30_000
const MAX_RETRY_MS = 60_000

/** One status for several syncs running side by side: any error wins, then any in-flight sync, then all-synced. */
export function combineStatus(...statuses) {
  if (statuses.includes('error')) return 'error'
  if (statuses.includes('syncing')) return 'syncing'
  return statuses.length && statuses.every((s) => s === 'synced') ? 'synced' : 'idle'
}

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
 * @param {{ get(): object, replace(p: object): void, subscribe(l: () => void): () => void }} o.store a document store
 * @param {(local: object, remote: object) => object} o.merge pure and (for the server's sake) order-insensitive
 * @param {() => Promise<object>} o.fetchRemote
 * @param {(doc: object, opt?: { keepalive?: boolean }) => Promise<object>} o.putRemote resolves to the server's merged document
 * @param {(status: 'syncing' | 'synced' | 'error') => void} [o.onStatus]
 * @param {() => void} [o.onUnauthorized] the server says the session is gone
 * @param {{ sub: string, read(): string, write(owner: string): void, empty(): object, guestMerge(local: object, remote: object): object }} [o.ownership]
 *   who owns the local copy ('guest' or an account sub, see lib/owner.js) decides the FIRST merge after sign-in:
 *   the same account -> `merge`; a guest copy -> `guestMerge` (a union: nothing the guest added is lost);
 *   another account's copy -> discarded (reset to `empty()`) and the server copy taken. After that first merge the copy is
 *   tagged with `sub`, and `merge` rules from then on.
 */
export function createDocSync({ store, merge, fetchRemote, putRemote, onStatus = () => {}, onUnauthorized = () => {}, ownership = null, debounceMs = PUSH_DEBOUNCE_MS, now = () => Date.now(), setTimer = setTimeout, clearTimer = clearTimeout }) {
  let active = false
  let synced = null // the store state the server is known to have (by identity); anything else is unsent
  let adopting = false // true while we write the server's data into the store ourselves
  let timer = null
  let inflight = null
  let failures = 0
  let unsubscribe = () => {}
  let lastPull = -Infinity // when we last asked the server for its copy (start or refresh)
  let pulled = false // the first merge with the server copy has happened (and the local copy is tagged with this account)
  let initialMerge = merge

  const dirty = () => store.get() !== synced

  function adopt(next) {
    if (sameDoc(next, store.get())) return
    adopting = true
    try { store.replace(next) } finally { adopting = false }
  }

  /** Fold the server copy into the store. The very first one applies the ownership rule, then tags the copy as this account's. */
  function applyRemote(remote) {
    adopt((pulled ? merge : initialMerge)(store.get(), remote))
    if (!pulled) {
      pulled = true
      ownership?.write(ownership.sub)
    }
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
    onStatus('syncing')
    inflight = (async () => {
      if (!pulled) { // the first pull failed earlier: never PUT before the ownership-aware merge has happened
        lastPull = now()
        const first = await fetchRemote()
        if (!active) return null
        applyRemote(first)
      }
      const sent = store.get()
      return { sent, remote: await putRemote(sent, { keepalive }) }
    })()
      .then((res) => {
        if (!active || !res) return
        const { sent, remote } = res
        const cur = store.get()
        adopt(merge(cur, remote)) // pulls in what other devices did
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
      if (ownership) {
        const mode = ownerMode(ownership.read(), ownership.sub)
        if (mode === 'guest') initialMerge = ownership.guestMerge
        if (mode === 'other') adopt(ownership.empty()) // another account's copy never reaches this account (or its screen)
      }
      try {
        lastPull = now()
        const remote = await fetchRemote()
        if (!active) return
        applyRemote(remote)
      } catch (err) {
        fail(err)
        if (!active) return
      }
      unsubscribe = store.subscribe(() => { if (!adopting && dirty()) schedule() })
      if (failures === 0) await push()
    },
    /**
     * Pull the server copy and merge it in (a tab that sat hidden for hours must not push a stale document over
     * another device's edits). Throttled, skipped while a push is in flight, never throws, never flags an error:
     * a failed background pull just waits for the next window. Only a 401 is acted on.
     */
    async refresh() {
      if (!active || inflight || now() - lastPull < REFRESH_MIN_INTERVAL_MS) return
      lastPull = now()
      try {
        const remote = await fetchRemote()
        if (!active) return
        const wasClean = !dirty()
        applyRemote(remote)
        if (wasClean && sameDoc(store.get(), remote)) synced = store.get() // we now hold exactly what the server holds
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) fail(err)
      }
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

/** @param {{ store: object, api: { getProgress(): Promise<object>, putProgress(doc: object, opt?: object): Promise<object> } } & object} o */
export const createProgressSync = ({ store, api, owner = null, ...opts }) =>
  createDocSync({
    store, merge: mergeProgress, fetchRemote: () => api.getProgress(), putRemote: (doc, o) => api.putProgress(doc, o),
    // progress and bookmarks are a union already, so a guest copy merges with the same function
    ownership: owner && { ...owner, empty: emptyProgress, guestMerge: mergeProgress },
    ...opts,
  })

/** Sign-out: reading progress and bookmarks belong to the account too. Same reset as the playlist (see syncPlaylist.js). */
export function clearLocalProgress(store, ownerKey = null, storage) {
  store.replace(emptyProgress())
  store.flush()
  if (ownerKey) writeOwner(ownerKey, GUEST, storage)
}
