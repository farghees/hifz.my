import { Fragment, useMemo } from 'react'
import { useClock } from '../../hooks/usePlayer.jsx'
import { splitWordsEx } from '../../lib/text.js'

/**
 * Word-level highlight for the ayah being recited. Only the active ayah mounts this, and only it
 * re-renders as words change. Enabled when our word split equals the audio's segment count;
 * otherwise (some reciters/ayat) it falls back to plain text rather than highlighting wrongly.
 * field: which stored text `text` is ('a' text_uthmani | 'q' text_qpc_hafs body); a word with `glue` is written with
 * no space after the previous one (text_qpc_hafs fuses three quran.com word pairs, e.g. 15:7).
 */
export default function LiveWords({ text, field = 'a' }) {
  const word = useClock((c) => c.word)
  const max = useClock((c) => c.wordMax)
  const { words, glue } = useMemo(() => splitWordsEx(text, field), [text, field])
  if (!max || max !== words.length) return text
  return words.map((w, i) => (
    <Fragment key={i}>
      <span className={(word === i + 1 ? 'w on' : 'w') + (glue[i] ? ' glued' : '') + (glue[i + 1] ? ' glues' : '')}>{w}</span>{i < words.length - 1 && !glue[i + 1] ? ' ' : ''}
    </Fragment>
  ))
}
