import { memo } from 'react'
import { Bookmark, Copy, Excerpt, Leaf, Play, Repeat } from '../Icons.jsx'
import { useT } from '../../i18n/I18nContext.jsx'
import { endMark, verseArabic } from '../../lib/arabicText.js'
import StarBadge from '../StarBadge.jsx'
import LiveWords, { StaticWords } from './LiveWords.jsx'

/** One ayah card. Memoised on primitives so a playback tick only re-renders 1-2 rows. */
const Ayah = memo(function Ayah({ s, v, active, inRange, bookmarked, memorised, showMs, showEn, arFont, tap, tj, actions }) {
  const t = useT()
  const { text, field } = verseArabic(v, arFont)
  const flat = tj?.[field === 'q' ? 1 : 0] // this verse's tajweed ranges for the displayed text (undefined: colours off / not loaded yet)
  return (
    <article id={`a-${s}-${v.n}`} data-s={s} data-n={v.n}
      className={'ayah' + (active ? ' active' : '') + (inRange ? ' in-range' : '') + (memorised ? ' memorised' : '')}
      aria-label={t('ayah.aria', { s, n: v.n })} aria-current={active ? 'true' : undefined}>
      <header className="ayah-head">
        <StarBadge n={v.n} small label={t('ayah.star', { n: v.n })} />
        {v.sj && <span className="chip sajdah" title={t('ayah.sajdahTitle')}>۩ {t('ayah.sajdah')}</span>}
        {memorised && <span className="chip mem">{t('ayah.memorised')}</span>}
        <div className="ayah-actions" role="toolbar" aria-label={t('ayah.actions', { n: v.n })}>
          <button className="act" onClick={() => actions.play(s, v.n)} aria-label={t('ayah.play', { n: v.n })} title={t('ayah.playTitle')}><Play /></button>
          <button className="act" onClick={() => actions.repeat(s, v.n)} aria-label={t('ayah.repeat', { n: v.n })} title={t('ayah.repeatTitle')}><Repeat /></button>
          <button className="act" onClick={() => actions.copy(s, v.n)} aria-label={t('ayah.copy', { n: v.n })} title={t('ayah.copyTitle')}><Copy /></button>
          <button className={'act' + (bookmarked ? ' on' : '')} onClick={() => actions.bookmark(s, v.n)} aria-pressed={bookmarked} aria-label={t('ayah.bookmark', { n: v.n })} title={t('ayah.bookmarkTitle')}><Bookmark filled={bookmarked} /></button>
          <button className="act" onClick={() => actions.excerpt(s, v.n)} aria-haspopup="dialog" aria-label={t('ayah.excerpt', { n: v.n })} title={t('ayah.excerptTitle')}><Excerpt /></button>
          <button className={'act' + (memorised ? ' on' : '')} onClick={() => actions.memorise(s, v.n, !memorised)} aria-pressed={memorised} aria-label={t('ayah.memorise', { n: v.n })} title={t('ayah.memoriseTitle')}><Leaf filled={memorised} /></button>
        </div>
      </header>
      <p className="ar" lang="ar" dir="rtl">{active ? <LiveWords s={s} n={v.n} text={text} field={field} flat={flat} tap={tap} /> : <StaticWords s={s} n={v.n} text={text} field={field} flat={flat} tap={tap} />}{'\u00a0'}<span className="ayah-end" aria-hidden="true">{endMark(v.n, field)}</span></p>
      {showMs && v.m && <p className="tr tr-ms" lang="ms">{v.m}</p>}
      {showEn && v.e && <p className="tr tr-en" lang="en">{v.e}</p>}
    </article>
  )
})

export default Ayah
