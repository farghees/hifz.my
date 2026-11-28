import { createContext, useContext, useEffect, useState } from 'react'
import { loadBlocks, loadChapters, loadJuzIndex, loadPageIndex } from '../lib/data.js'

const ChaptersCtx = createContext({ chapters: [], status: 'loading', reload: () => {} })

export function ChaptersProvider({ children }) {
  const [state, setState] = useState({ chapters: [], status: 'loading' })
  const [nonce, setNonce] = useState(0)
  useEffect(() => {
    let live = true
    setState((s) => ({ ...s, status: 'loading' }))
    loadChapters().then(
      (chapters) => live && setState({ chapters, status: 'ok' }),
      () => live && setState({ chapters: [], status: 'error' }),
    )
    return () => { live = false }
  }, [nonce])
  return <ChaptersCtx.Provider value={{ ...state, reload: () => setNonce((n) => n + 1) }}>{children}</ChaptersCtx.Provider>
}

export const useChapters = () => useContext(ChaptersCtx)

function useLoaded(loader, key) {
  const [state, setState] = useState({ data: null, status: 'loading' })
  const [nonce, setNonce] = useState(0)
  useEffect(() => {
    let live = true
    setState((s) => ({ data: s.data, status: 'loading' }))
    loader().then(
      (data) => live && setState({ data, status: 'ok' }),
      () => live && setState({ data: null, status: 'error' }),
    )
    return () => { live = false }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, nonce])
  return { ...state, reload: () => setNonce((n) => n + 1) }
}

export const useJuzIndex = () => useLoaded(loadJuzIndex, 'juz')
export const usePageIndex = () => useLoaded(loadPageIndex, 'pages')

/** Verse blocks for a list of ranges (lazy per-surah JSON). `key` must change when ranges do. */
export function useBlocks(ranges, key) {
  const r = useLoaded(() => (ranges?.length ? loadBlocks(ranges) : Promise.resolve([])), key)
  // never show blocks that belong to a previous key while the next one loads
  return { ...r, blocks: r.status === 'ok' ? r.data : [] }
}
