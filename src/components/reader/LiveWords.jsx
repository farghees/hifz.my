import { Fragment, useMemo, useSyncExternalStore } from 'react'
import { useClock } from '../../hooks/usePlayer.jsx'
import { useT } from '../../i18n/I18nContext.jsx'
import { decodeRanges, sliceByRanges, TAJWEED_RULES, wordStarts } from '../../lib/tajweed.js'
import { splitWordsEx } from '../../lib/text.js'
import { wordPlayer } from '../../lib/wordPlayer.js'

/**
 * One piece of a word. Tajweed pieces are colour-only <span class="tj tj-N">: no padding, margin or border, so the Arabic
 * letters keep joining across the span boundaries (a styled box would cut the shaping).
 */
function Pieces({ pieces }) {
  const t = useT()
  if (pieces.length === 1 && pieces[0].code === null) return pieces[0].text
  return pieces.map((p, i) => (p.code === null
    ? <Fragment key={i}>{p.text}</Fragment>
    : <span key={i} className={`tj tj-${p.code}`} data-tj={p.code} title={t(`tajweed.rule.${TAJWEED_RULES[p.code].key}.label`)}>{p.text}</span>))
}

/** word index (1-based) of the clip sounding in verse s:n, else 0. Only the ayah that owns the word re-renders when it changes. */
const useHearing = (s, n) => useSyncExternalStore(wordPlayer.subscribe, () => { const h = wordPlayer.get(); return h.s === s && h.n === n ? h.w : 0 })

function WordList({ text, field, flat, tap, current, hearing }) {
  const { words, glue } = useMemo(() => splitWordsEx(text, field), [text, field])
  const ranges = useMemo(() => (flat?.length ? decodeRanges(flat) : null), [flat])
  const starts = useMemo(() => (ranges ? wordStarts(words, glue) : null), [ranges, words, glue])
  return words.map((w, i) => {
    const cls = (current === i + 1 ? 'w on' : 'w') + (hearing === i + 1 ? ' hear' : '') + (glue[i] ? ' glued' : '') + (glue[i + 1] ? ' glues' : '')
    const pieces = ranges ? sliceByRanges(text, starts[i], starts[i] + w.length, ranges) : null
    return (
      <Fragment key={i}>
        <span className={cls} data-w={tap ? i + 1 : undefined}>{pieces ? <Pieces pieces={pieces} /> : w}</span>{i < words.length - 1 && !glue[i + 1] ? ' ' : ''}
      </Fragment>
    )
  })
}

/**
 * The words of one ayah as <span class="w"> (only when something needs them: tap-to-hear or tajweed colours; otherwise the plain
 * text is rendered, exactly as before). `flat` = this verse's tajweed ranges for `field` (encoded), `tap` = words are tappable
 * (data-w carries the 1-based word index; Reader handles the click once for the whole list).
 */
export function StaticWords({ s, n, text, field = 'a', flat, tap }) {
  const hearing = useHearing(s, n)
  if (!tap && !flat?.length) return text
  return <WordList text={text} field={field} flat={flat} tap={tap} current={0} hearing={hearing} />
}

/**
 * Word-level highlight for the ayah being recited. Only the active ayah mounts this, and only it re-renders as words change.
 * The highlight needs our word split to equal the audio's segment count; otherwise (some reciters/ayat) no word is lit rather
 * than a wrong one - and the words are still rendered when tap / tajweed need them.
 * field: which stored text `text` is ('a' text_uthmani | 'q' text_qpc_hafs body); a word with `glue` is written with
 * no space after the previous one (text_qpc_hafs fuses three quran.com word pairs, e.g. 15:7).
 */
export default function LiveWords({ s, n, text, field = 'a', flat, tap }) {
  const word = useClock((c) => c.word)
  const max = useClock((c) => c.wordMax)
  const hearing = useHearing(s, n)
  const count = useMemo(() => splitWordsEx(text, field).words.length, [text, field])
  const aligned = max && max === count
  if (!aligned && !tap && !flat?.length) return text
  return <WordList text={text} field={field} flat={flat} tap={tap} current={aligned ? word : 0} hearing={hearing} />
}
