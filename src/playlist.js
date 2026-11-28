// Playlist ("Senarai Main") document — same load / save / merge shape as progress.js so a future
// Google-login sync can treat both identically:  merged = mergePlaylists(local, remote).
//
// { v: 1, updatedAt: ms, items: [surahId, ...] (ordered, unique), repeat: bool, shuffle: bool,
//   starterDismissed: bool }
import { createDocStore } from './lib/docStore.js'
import { readJson, safeStorage, writeJson } from './lib/storage.js'

export const PLAYLIST_VERSION = 1
export const PLAYLIST_KEY = 'hifz.full.playlist.v1'

export const emptyPlaylist = () => ({ v: PLAYLIST_VERSION, updatedAt: 0, items: [], repeat: false, shuffle: false, starterDismissed: false })

export function sanitizePlaylist(raw) {
  const out = emptyPlaylist()
  if (!raw || typeof raw !== 'object') return out
  out.updatedAt = Number(raw.updatedAt) || 0
  const seen = new Set()
  for (const id of Array.isArray(raw.items) ? raw.items : []) {
    if (Number.isInteger(id) && id >= 1 && id <= 114 && !seen.has(id)) { seen.add(id); out.items.push(id) }
  }
  out.repeat = Boolean(raw.repeat)
  out.shuffle = Boolean(raw.shuffle)
  out.starterDismissed = Boolean(raw.starterDismissed)
  return out
}

export const loadPlaylist = (storage = safeStorage()) => sanitizePlaylist(readJson(PLAYLIST_KEY, null, storage))
export const savePlaylist = (p, storage = safeStorage()) => writeJson(PLAYLIST_KEY, p, storage)

const touch = (p, patch, now) => ({ ...p, ...patch, updatedAt: now })

export const hasItem = (p, id) => p.items.includes(id)
export const addItems = (p, ids, now = Date.now()) => {
  const fresh = ids.filter((id, i) => !p.items.includes(id) && ids.indexOf(id) === i)
  return fresh.length ? touch(p, { items: [...p.items, ...fresh] }, now) : p
}
export const addItem = (p, id, now) => addItems(p, [id], now)
export const removeItem = (p, id, now = Date.now()) => (hasItem(p, id) ? touch(p, { items: p.items.filter((x) => x !== id) }, now) : p)
export const toggleItem = (p, id, now) => (hasItem(p, id) ? removeItem(p, id, now) : addItem(p, id, now))
export const clearItems = (p, now = Date.now()) => (p.items.length ? touch(p, { items: [] }, now) : p)

/** Move the item at index `from` to index `to` (clamped). */
export function moveItem(p, from, to, now = Date.now()) {
  const n = p.items.length
  if (from < 0 || from >= n) return p
  const dest = Math.min(n - 1, Math.max(0, to))
  if (dest === from) return p
  const items = p.items.slice()
  const [it] = items.splice(from, 1)
  items.splice(dest, 0, it)
  return touch(p, { items }, now)
}

export const setRepeat = (p, v, now = Date.now()) => (p.repeat === v ? p : touch(p, { repeat: v }, now))
export const setShuffle = (p, v, now = Date.now()) => (p.shuffle === v ? p : touch(p, { shuffle: v }, now))
export const dismissStarter = (p, now = Date.now()) => (p.starterDismissed ? p : touch(p, { starterDismissed: true }, now))

/** Last-writer-wins on the whole document (a playlist is an ordered list, so a union would be wrong). */
export function mergePlaylists(a, b) {
  const A = sanitizePlaylist(a)
  const B = sanitizePlaylist(b)
  return A.updatedAt >= B.updatedAt ? A : B
}

export const createPlaylistStore = (storage = safeStorage()) =>
  createDocStore({ key: PLAYLIST_KEY, sanitize: sanitizePlaylist, storage })
