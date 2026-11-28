import { useEffect } from 'react'
import { usePlayer } from './usePlayer.jsx'

const TEXT_ENTRY = 'input, textarea, select, [contenteditable="true"]'

/**
 * Space = play/pause, ArrowRight/ArrowLeft = next/previous ayah.
 * Ignored while typing, inside dialogs, or when a native control owns the key (focused
 * buttons/links keep their normal Space/Enter behaviour; sliders keep their arrow keys).
 */
export function useShortcuts() {
  const { toggle, next, prev } = usePlayer()
  useEffect(() => {
    const onKey = (e) => {
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return
      const t = e.target
      if (t.closest?.(TEXT_ENTRY) || t.closest?.('[role="dialog"]')) return
      if (e.key === ' ' || e.code === 'Space') {
        if (t.closest?.('button, a, summary, [role="button"]')) return
        e.preventDefault()
        toggle()
      } else if (e.key === 'ArrowRight') { e.preventDefault(); next() }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); prev() }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [toggle, next, prev])
}
