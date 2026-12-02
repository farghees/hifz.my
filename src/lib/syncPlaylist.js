// The playlist ("Senarai Main") flavour of lib/syncProgress.js: same local-first flow, merged with
// mergePlaylists (newer updatedAt wins for the whole document).
import { mergePlaylists } from '../playlist.js'
import { createDocSync } from './syncProgress.js'

/** @param {{ store: object, api: { getPlaylist(): Promise<object>, putPlaylist(doc: object, opt?: object): Promise<object> } } & object} o */
export const createPlaylistSync = ({ store, api, ...opts }) =>
  createDocSync({ store, merge: mergePlaylists, fetchRemote: () => api.getPlaylist(), putRemote: (doc, o) => api.putPlaylist(doc, o), ...opts })
