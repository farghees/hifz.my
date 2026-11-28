import { useEffect, useMemo, useState } from 'react'
import { loadTajweed } from '../lib/data.js'

/**
 * Tajweed rule ranges for the surahs in `blocks`, fetched (and cached by lib/data.js) only while `enabled`: with "Tajwid berwarna"
 * off nothing is requested. Returns { rows, status } where rows is a Map surah -> [[a, q], ...] (one entry per verse) holding
 * the surahs loaded so far, and status is 'off' | 'loading' | 'ok' | 'error'.
 */
const OFF = { rows: new Map(), status: 'off' }

export function useTajweed(blocks, enabled) {
  const ids = useMemo(() => [...new Set(blocks.map((b) => b.s))].sort((x, y) => x - y), [blocks])
  const key = ids.join(',')
  const [state, setState] = useState({ rows: new Map(), status: 'off' })
  useEffect(() => {
    if (!enabled || !ids.length) { setState((s) => (s.status === 'off' ? s : { ...s, status: 'off' })); return }
    let live = true
    setState((s) => ({ ...s, status: 'loading' }))
    Promise.all(ids.map(async (id) => [id, (await loadTajweed(id)).v])).then(
      (pairs) => live && setState({ rows: new Map(pairs), status: 'ok' }),
      () => live && setState((s) => ({ ...s, status: 'error' })),
    )
    return () => { live = false }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, key])
  return enabled ? state : OFF
}
