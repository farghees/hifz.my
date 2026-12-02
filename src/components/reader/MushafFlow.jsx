import { Fragment } from 'react'
import { useSettings } from '../../hooks/useSettings.jsx'
import { useT } from '../../i18n/I18nContext.jsx'
import { endMark, verseArabic } from '../../lib/arabicText.js'
import LiveWords, { StaticWords } from './LiveWords.jsx'
import SurahHeading, { Bismillah } from './SurahHeading.jsx'

/**
 * Mushaf-style reading: Arabic only, continuous flow, grouped by page_number with page separators.
 * Surah headings/bismillah interrupt the flow exactly where a surah begins.
 */
export default function MushafFlow({ blocks, chapters, active, bismillahOn = null, onPlay, showHeadings, tajweed }) {
  const t = useT()
  const { settings } = useSettings()
  const tap = settings.wordAudio // a tap on a word plays the word; a tap elsewhere on the ayah still plays the ayah (as before)
  const out = []
  let page = null
  let juz = null
  let run = null // current <p> being filled
  const closeRun = () => { if (run) { out.push(run); run = null } }

  for (const b of blocks) {
    const ch = chapters.find((c) => c.id === b.s)
    if (b.f === 1 && ch) {
      closeRun()
      out.push(<Fragment key={`h-${b.s}`}>{showHeadings && <SurahHeading ch={ch} compact />}{ch.id !== 1 && ch.id !== 9 && <Bismillah active={bismillahOn === ch.id} />}</Fragment>)
    }
    for (const v of b.verses) {
      if (v.p !== page) {
        closeRun()
        out.push(
          <div key={`p-${v.p}`} className="page-sep" role="separator" aria-label={t('page.sepLabel', { n: v.p })}>
            <span>{t('page.sepShort', { n: v.p })}</span>
            {v.j !== juz && <span className="page-juz">{t('page.sepJuz', { n: v.j })}</span>}
          </div>,
        )
        page = v.p
        juz = v.j
      }
      if (!run) run = { key: `r-${b.s}-${v.n}`, items: [] }
      const on = active === `${b.s}:${v.n}`
      const { text, field } = verseArabic(v, settings.arabicFont)
      const flat = tajweed?.get(b.s)?.[v.n - 1]?.[field === 'q' ? 1 : 0]
      run.items.push(
        <span key={v.n} id={`a-${b.s}-${v.n}`} data-s={b.s} data-n={v.n} className={'mv' + (on ? ' active' : '')}
          onClick={(e) => { if (!(tap && e.target.closest?.('[data-w]'))) onPlay(b.s, v.n) }}>
          {on ? <LiveWords s={b.s} n={v.n} text={text} field={field} flat={flat} tap={tap} /> : <StaticWords s={b.s} n={v.n} text={text} field={field} flat={flat} tap={tap} />}{' '}
          <button className="end-mark" onClick={(e) => { e.stopPropagation(); onPlay(b.s, v.n) }} aria-label={t('mushaf.playFrom', { n: v.n })}>{endMark(v.n, field)}</button>{' '}
        </span>,
      )
    }
  }
  closeRun()
  return (
    <div className="mushaf">
      {out.map((o) => (o?.items ? <p key={o.key} className="mushaf-run" lang="ar" dir="rtl">{o.items}</p> : o))}
    </div>
  )
}
