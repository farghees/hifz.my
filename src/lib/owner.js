// Who owns the local copy of a synced document (playlist, progress + bookmarks): 'guest', or the account's Google `sub`.
// One small localStorage key per document, next to the document itself. A missing key (every browser that has data from
// before this existed) means 'guest'. The email is never stored.
import { readJson, safeStorage, writeJson } from './storage.js'

export const GUEST = 'guest'
export const PLAYLIST_OWNER_KEY = 'hifz.full.playlist.owner.v1'
export const PROGRESS_OWNER_KEY = 'hifz.full.progress.owner.v1'

export function readOwner(key, storage = safeStorage()) {
  const v = readJson(key, null, storage)
  return typeof v === 'string' && v ? v : GUEST
}
export function writeOwner(key, owner, storage = safeStorage()) {
  if (owner === GUEST) { try { storage?.removeItem(key) } catch { /* nothing to clean */ } return }
  writeJson(key, owner, storage)
}

/** How a sign-in as `sub` must treat a local copy owned by `owner`: 'same' account, a 'guest' copy, or 'other' account's copy. */
export const ownerMode = (owner, sub) => (owner === sub ? 'same' : owner === GUEST ? 'guest' : 'other')

/** The `owner` option of createPlaylistSync / createProgressSync for one document. */
export const ownerFor = (key, sub, storage = safeStorage()) => ({ sub, read: () => readOwner(key, storage), write: (o) => writeOwner(key, o, storage) })
