import { useEffect } from 'react'

export function useTitle(title) {
  useEffect(() => { document.title = title ? `${title} · Mushaf Hifz` : 'Mushaf Hifz · Al-Quran' }, [title])
}
