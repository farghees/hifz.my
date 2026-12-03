// The playlist ("Senarai Main") flavour of lib/syncProgress.js: same local-first flow, merged with
// mergePlaylists (newer updatedAt wins for the whole document).
import { emptyPlaylist, mergePlaylists } from '../playlist.js'
import { createDocSync } from './syncProgress.js'

/** @param {{ store: object, api: { getPlaylist(): Promise<object>, putPlaylist(doc: object, opt?: object): Promise<object> } } & object} o */
export const createPlaylistSync = ({ store, api, ...opts }) =>
  createDocSync({ store, merge: mergePlaylists, fetchRemote: () => api.getPlaylist(), putRemote: (doc, o) => api.putPlaylist(doc, o), ...opts })

/**
 * Sign-out: the playlist belongs to the account, not to the browser. Reset the store (memory and localStorage, at once)
 * so the next visitor or account starts clean instead of inheriting, and then merging into their own account, this list.
 * emptyPlaylist() (updatedAt 0, clearedAt 0), NOT clearItems(): a deliberate clear would win the merge and wipe the account's
 * list on every device the next time it signs in. Call it after the sync has been stopped, or its subscriber would push the reset.
 */
export function clearLocalPlaylist(store) {
  store.replace(emptyPlaylist())
  store.flush()
}
