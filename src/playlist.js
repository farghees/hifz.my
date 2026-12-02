// Playlist ("Senarai Main") document — same load / save / merge shape as progress.js, so the Google-login
// sync (lib/syncProgress.js createDocSync, server/app.js /api/playlist) treats both identically:
//   merged = mergePlaylists(local, remote).
//
// { v: 2, updatedAt: ms, items: [item, ...] (ordered, unique by id), repeat: bool, shuffle: bool,
//   starterDismissed: bool }
// item = { id, kind: 'surah', surah } | { id, kind: 'range', surah, from, to }   (see lib/playlistItems.js)
// v1 stored `items: [surahId, ...]`; sanitizePlaylist() migrates that on load/merge (same storage key),
// so nobody loses their list and an old device's document still merges.
import { createDocStore } from './lib/docStore.js'
import { sanitizeItem, surahItem } from './lib/playlistItems.js'
import { readJson, safeStorage, writeJson } from './lib/storage.js'

export const PLAYLIST_VERSION = 2
export const PLAYLIST_KEY = 'hifz.full.playlist.v1'
export const MAX_PLAYLIST_ITEMS = 500 // keeps a synced document small (the server stores whatever sanitizePlaylist lets through)

export const emptyPlaylist = () => ({ v: PLAYLIST_VERSION, updatedAt: 0, items: [], repeat: false, shuffle: false, starterDismissed: false })

export function sanitizePlaylist(raw) {
  const out = emptyPlaylist()
  if (!raw || typeof raw !== 'object') return out
  out.updatedAt = Number(raw.updatedAt) || 0
  const seen = new Set()
  for (const r of Array.isArray(raw.items) ? raw.items : []) {
    const item = sanitizeItem(r)
    if (item && !seen.has(item.id)) { seen.add(item.id); out.items.push(item) }
    if (out.items.length >= MAX_PLAYLIST_ITEMS) break
  }
  out.repeat = Boolean(raw.repeat)
  out.shuffle = Boolean(raw.shuffle)
  out.starterDismissed = Boolean(raw.starterDismissed)
  return out
}

export const loadPlaylist = (storage = safeStorage()) => sanitizePlaylist(readJson(PLAYLIST_KEY, null, storage))
export const savePlaylist = (p, storage = safeStorage()) => writeJson(PLAYLIST_KEY, p, storage)

const touch = (p, patch, now) => ({ ...p, ...patch, updatedAt: now })

export const hasItem = (p, id) => p.items.some((i) => i.id === id)
export const hasSurah = (p, surah) => hasItem(p, surahItem(surah).id)
/** Append items that are not in the list yet (same id = same item). Returns `p` itself when nothing is new. */
export const addItems = (p, items, now = Date.now()) => {
  const have = new Set(p.items.map((i) => i.id))
  const fresh = items.filter((i) => !have.has(i.id) && have.add(i.id))
  return fresh.length ? touch(p, { items: [...p.items, ...fresh] }, now) : p
}
export const addItem = (p, item, now) => addItems(p, [item], now)
export const removeItem = (p, id, now = Date.now()) => (hasItem(p, id) ? touch(p, { items: p.items.filter((i) => i.id !== id) }, now) : p)
/** The heart on a surah: adds / removes the whole-surah item only (excerpts of it stay). */
export const toggleSurah = (p, surah, now) => (hasSurah(p, surah) ? removeItem(p, surahItem(surah).id, now) : addItem(p, surahItem(surah), now))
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

/**
 * Last-writer-wins on the whole document (a playlist is an ordered list, so a union would be wrong).
 * Equal timestamps are broken by comparing the serialised documents, so the result does not depend on
 * argument order: every device and the server converge on the same playlist.
 */
export function mergePlaylists(a, b) {
  const A = sanitizePlaylist(a)
  const B = sanitizePlaylist(b)
  if (A.updatedAt !== B.updatedAt) return A.updatedAt > B.updatedAt ? A : B
  return JSON.stringify(A) >= JSON.stringify(B) ? A : B
}

export const createPlaylistStore = (storage = safeStorage()) =>
  createDocStore({ key: PLAYLIST_KEY, sanitize: sanitizePlaylist, storage })
