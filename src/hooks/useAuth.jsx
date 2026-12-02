import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { useToast } from '../components/Toast.jsx'
import { api } from '../lib/authApi.js'
import { createProgressSync } from '../lib/syncProgress.js'
import { progressStore } from './useProgress.js'

// Optional Google login. Guests (and any visit where /api is unavailable) keep the local-only app unchanged;
// signed-in users additionally sync progress through src/lib/syncProgress.js.
const Ctx = createContext({ googleClientId: null, user: null, syncStatus: 'idle', signIn: async () => {}, signOut: async () => {} })

export function AuthProvider({ children }) {
  const toast = useToast()
  const [googleClientId, setClientId] = useState(null)
  const [user, setUser] = useState(null)
  const [syncStatus, setSyncStatus] = useState('idle') // idle | syncing | synced | error
  const syncRef = useRef(null)

  const beginSync = useCallback(() => {
    syncRef.current?.stop()
    const sync = createProgressSync({
      store: progressStore,
      api,
      onStatus: setSyncStatus,
      onUnauthorized: () => { setUser(null); setSyncStatus('idle') }, // session expired: back to guest, local data untouched
    })
    syncRef.current = sync
    void sync.start()
  }, [])

  useEffect(() => {
    let off = false
    ;(async () => {
      const id = await api.getClientId()
      if (off || !id) return
      setClientId(id)
      const me = await api.getMe().catch(() => null)
      if (off || !me) return
      setUser(me)
      beginSync()
    })()
    return () => { off = true; syncRef.current?.stop() }
  }, [beginSync])

  useEffect(() => {
    if (!user) return undefined
    const onHide = () => document.visibilityState === 'hidden' && void syncRef.current?.flush({ keepalive: true })
    document.addEventListener('visibilitychange', onHide)
    return () => document.removeEventListener('visibilitychange', onHide)
  }, [user])

  const signIn = useCallback(async (credential) => {
    try {
      setUser(await api.login(credential))
      beginSync()
    } catch {
      toast('Log masuk tidak berjaya. Sila cuba lagi.')
    }
  }, [beginSync, toast])

  const signOut = useCallback(async () => {
    const sync = syncRef.current
    await sync?.flush().catch(() => {}) // best effort: hand over what is pending first
    sync?.stop()
    syncRef.current = null
    await api.logout().catch(() => {})
    setUser(null)
    setSyncStatus('idle')
    toast('Anda telah log keluar. Kemajuan pada peranti ini dikekalkan.')
  }, [toast])

  const value = useMemo(() => ({ googleClientId, user, syncStatus, signIn, signOut }), [googleClientId, user, syncStatus, signIn, signOut])
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export const useAuth = () => useContext(Ctx)
