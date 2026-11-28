import { useCallback, useEffect, useState } from 'react'
import { fetchReciters } from '../lib/api.js'

/** Reciter list from the qdc API. status: 'loading' | 'ok' | 'error' (text stays usable on error). */
export function useReciters() {
  const [state, setState] = useState({ list: [], status: 'loading' })
  const [nonce, setNonce] = useState(0)
  useEffect(() => {
    let live = true
    setState((s) => ({ ...s, status: 'loading' }))
    fetchReciters().then(
      (list) => live && setState({ list, status: 'ok' }),
      () => live && setState({ list: [], status: 'error' }),
    )
    return () => { live = false }
  }, [nonce])
  const retry = useCallback(() => setNonce((n) => n + 1), [])
  return { ...state, retry }
}
