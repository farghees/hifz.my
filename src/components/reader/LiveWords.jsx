import { Fragment, useMemo } from 'react'
import { useClock } from '../../hooks/usePlayer.jsx'
import { splitWords } from '../../lib/text.js'

/**
 * Word-level highlight for the ayah being recited. Only the active ayah mounts this, and only it
 * re-renders as words change. Enabled when our word split equals the audio's segment count;
 * otherwise (some reciters/ayat) it falls back to plain text rather than highlighting wrongly.
 */
export default function LiveWords({ text }) {
  const word = useClock((c) => c.word)
  const max = useClock((c) => c.wordMax)
  const words = useMemo(() => splitWords(text), [text])
  if (!max || max !== words.length) return text
  return words.map((w, i) => (
    <Fragment key={i}>
      <span className={word === i + 1 ? 'w on' : 'w'}>{w}</span>{i < words.length - 1 ? ' ' : ''}
    </Fragment>
  ))
}
