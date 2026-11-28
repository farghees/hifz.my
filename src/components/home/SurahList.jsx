import { memo } from 'react'
import { Link } from 'react-router-dom'
import { useProgress } from '../../hooks/useProgress.js'
import { surahStats } from '../../progress.js'
import PlaylistToggle from '../PlaylistToggle.jsx'
import StarBadge from '../StarBadge.jsx'

const PLACE = { makkah: 'Makki', madinah: 'Madani' }

const Card = memo(function Card({ c, mem, read }) {
  const pctMem = (mem / c.n) * 100
  const pctRead = (read / c.n) * 100
  return (
    <li className="sc-wrap">
      <Link to={`/surah/${c.id}`} className="surah-card" aria-label={`${c.id}. ${c.name}, ${c.ms}, ${c.n} ayat`}>
        <StarBadge n={c.id} />
        <span className="sc-body">
          <span className="sc-name">{c.name}</span>
          <span className="sc-meaning">{c.ms} <i lang="en">· {c.en}</i></span>
          <span className="sc-meta">
            <span className={`chip place-${c.place}`}>{PLACE[c.place]}</span>
            <span>{c.n} ayat</span>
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
  const p = useProgress()
  if (!chapters.length) return <p className="empty">Tiada surah sepadan dengan carian anda. · No surah matches.</p>
  return (
    <ul className="surah-grid">
      {chapters.map((c) => {
        const s = surahStats(p, c.id)
        return <Card key={c.id} c={c} mem={s.memorised} read={s.read} />
      })}
    </ul>
  )
}
