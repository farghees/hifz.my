import { memo } from 'react'
import { Link } from 'react-router-dom'
import { useProgress } from '../../hooks/useProgress.js'
import { useLang, useT } from '../../i18n/I18nContext.jsx'
import { surahMeaning } from '../../i18n/meaning.js'
import { surahStats } from '../../progress.js'
import PlaylistToggle from '../PlaylistToggle.jsx'
import StarBadge from '../StarBadge.jsx'

const Card = memo(function Card({ c, mem, read }) {
  const t = useT()
  const { lang } = useLang()
  const pctMem = (mem / c.n) * 100
  const pctRead = (read / c.n) * 100
  return (
    <li className="sc-wrap">
      <Link to={`/surah/${c.id}`} className="surah-card" aria-label={t('surah.cardLabel', { id: c.id, name: c.name, meaning: surahMeaning(c, lang), verses: t('surah.verses', { n: c.n }) })}>
        <StarBadge n={c.id} />
        <span className="sc-body">
          <span className="sc-name">{c.name}</span>
          <span className="sc-meaning" title={surahMeaning(c, lang)}>{surahMeaning(c, lang)}</span>
          <span className="sc-meta">
            <span className={`chip place-${c.place}`}>{t(`place.${c.place}`)}</span>
            <span>{t('surah.verses', { n: c.n })}</span>
          </span>
        </span>
        <span className="sc-ar" lang="ar" dir="rtl">{c.ar}</span>
        <span className="sc-prog" aria-hidden="true"><i className="read" style={{ width: `${pctRead}%` }} /><i className="mem" style={{ width: `${pctMem}%` }} /></span>
      </Link>
      <PlaylistToggle id={c.id} name={c.name} className="sc-add" />
    </li>
  )
})

export default function SurahList({ chapters }) {
  const t = useT()
  const p = useProgress()
  if (!chapters.length) return <p className="empty">{t('surah.none')}</p>
  return (
    <ul className="surah-grid">
      {chapters.map((c) => {
        const s = surahStats(p, c.id)
        return <Card key={c.id} c={c} mem={s.memorised} read={s.read} />
      })}
    </ul>
  )
}
