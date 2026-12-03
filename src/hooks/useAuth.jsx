import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { useToast } from '../components/Toast.jsx'
import { useT } from '../i18n/I18nContext.jsx'
import { api } from '../lib/authApi.js'
import { PLAYLIST_OWNER_KEY, PROGRESS_OWNER_KEY, ownerFor } from '../lib/owner.js'
import { clearLocalProgress, combineStatus, createProgressSync } from '../lib/syncProgress.js'
import { clearLocalPlaylist, createPlaylistSync } from '../lib/syncPlaylist.js'
import { playlistStore } from './usePlaylist.js'
import { progressStore } from './useProgress.js'

// Optional Google login. Guests (and any visit where /api is unavailable) keep the local-only app unchanged;
// signed-in users additionally sync progress + bookmarks (src/lib/syncProgress.js) and the playlist (src/lib/syncPlaylist.js),
// two independent documents with the same local-first flow. Everything synced follows the ACCOUNT, not the browser: the local
// copies are tagged with their owner (src/lib/owner.js) and the first merge after sign-in depends on it (same account: normal
// merge; guest: union; another account: dropped), and sign-out resets them.
const Ctx = createContext({ googleClientId: null, user: null, syncStatus: 'idle', signIn: async () => {}, signOut: async () => {} })

export function AuthProvider({ children }) {
  const toast = useToast()
  const t = useT()
  const [googleClientId, setClientId] = useState(null)
  const [user, setUser] = useState(null)
  const [syncStatus, setSyncStatus] = useState('idle') // idle | syncing | synced | error
  const syncsRef = useRef([]) // [progress sync, playlist sync]

  const stopSyncs = useCallback(() => {
    syncsRef.current.forEach((s) => s.stop())
    syncsRef.current = []
  }, [])

  const beginSync = useCallback((sub) => {
    stopSyncs()
    const statuses = { progress: 'idle', playlist: 'idle' }
    const report = (key) => (status) => {
      statuses[key] = status
      setSyncStatus(combineStatus(statuses.progress, statuses.playlist))
    }
    const onUnauthorized = () => { stopSyncs(); setUser(null); setSyncStatus('idle') } // session expired: back to guest, local data untouched
    const syncs = [
      createProgressSync({ store: progressStore, api, owner: ownerFor(PROGRESS_OWNER_KEY, sub), onStatus: report('progress'), onUnauthorized }),
      createPlaylistSync({ store: playlistStore, api, owner: ownerFor(PLAYLIST_OWNER_KEY, sub), onStatus: report('playlist'), onUnauthorized }),
    ]
    syncsRef.current = syncs
    syncs.forEach((s) => void s.start())
  }, [stopSyncs])

  useEffect(() => {
    let off = false
    ;(async () => {
      const id = await api.getClientId()
      if (off || !id) return
      setClientId(id)
      const me = await api.getMe().catch(() => null)
      if (off || !me) return
      setUser(me)
      beginSync(me.sub)
    })()
    return () => { off = true; stopSyncs() }
  }, [beginSync, stopSyncs])

  useEffect(() => {
    if (!user) return undefined
    const onVisibility = () => {
      const hidden = document.visibilityState === 'hidden'
      // hidden: hand over what is pending; visible again: pull what other devices did meanwhile (throttled inside)
      syncsRef.current.forEach((s) => void (hidden ? s.flush({ keepalive: true }) : s.refresh()))
    }
    document.addEventListener('visibilitychange', onVisibility)
    return () => document.removeEventListener('visibilitychange', onVisibility)
  }, [user])

  const signIn = useCallback(async (credential) => {
    try {
      const me = await api.login(credential)
      setUser(me)
      beginSync(me.sub)
    } catch {
      toast(t('auth.signInFailed'))
    }
  }, [beginSync, toast, t])

  const signOut = useCallback(async () => {
    await Promise.all(syncsRef.current.map((s) => s.flush().catch(() => {}))) // best effort: hand over what is pending first
    stopSyncs()
    // everything synced stays with the account (on the server); the next account / guest starts clean. Nothing is pushed.
    clearLocalPlaylist(playlistStore, PLAYLIST_OWNER_KEY)
    clearLocalProgress(progressStore, PROGRESS_OWNER_KEY)
    await api.logout().catch(() => {})
    setUser(null)
    setSyncStatus('idle')
    toast(t('auth.signedOut'))
  }, [stopSyncs, toast, t])

  const value = useMemo(() => ({ googleClientId, user, syncStatus, signIn, signOut }), [googleClientId, user, syncStatus, signIn, signOut])
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export const useAuth = () => useContext(Ctx)
