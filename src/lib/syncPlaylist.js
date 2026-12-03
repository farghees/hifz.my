// The playlist ("Senarai Main") flavour of lib/syncProgress.js: same local-first flow, merged with
// mergePlaylists (newer updatedAt wins for the whole document).
import { emptyPlaylist, mergeGuestPlaylist, mergePlaylists } from '../playlist.js'
import { GUEST, writeOwner } from './owner.js'
import { createDocSync } from './syncProgress.js'

/**
 * @param {{ store: object, api: { getPlaylist(): Promise<object>, putPlaylist(doc: object, opt?: object): Promise<object> } } & object} o
 * @param {{ sub: string, read(): string, write(owner: string): void }} [o.owner] see lib/owner.js: how the first merge treats the local copy
 *   same account: newer wins (a deliberate clear included); guest copy: union into the account's list; other account's copy: dropped.
 */
export const createPlaylistSync = ({ store, api, owner = null, ...opts }) =>
  createDocSync({
    store, merge: mergePlaylists, fetchRemote: () => api.getPlaylist(), putRemote: (doc, o) => api.putPlaylist(doc, o),
    ownership: owner && { ...owner, empty: emptyPlaylist, guestMerge: (local, remote) => mergeGuestPlaylist(remote, local) },
    ...opts,
  })

/**
 * Sign-out: the playlist belongs to the account, not to the browser. Reset the store (memory and localStorage, at once)
 * so the next visitor or account starts clean instead of inheriting, and then merging into their own account, this list.
 * emptyPlaylist() (updatedAt 0, clearedAt 0), NOT clearItems(): a deliberate clear would win the merge and wipe the account's
 * list on every device the next time it signs in. Call it after the sync has been stopped, or its subscriber would push the reset.
 */
export function clearLocalPlaylist(store, ownerKey = null, storage) {
  store.replace(emptyPlaylist())
  store.flush()
  if (ownerKey) writeOwner(ownerKey, GUEST, storage) // the empty copy is a guest's again
}
