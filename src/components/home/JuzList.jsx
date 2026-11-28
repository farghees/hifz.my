import { Link } from 'react-router-dom'
import { describeRanges, ayahCount } from '../../lib/indexes.js'

export default function JuzList({ juzIndex, chapters, juzNumbers }) {
  if (!juzNumbers.length) return <p className="empty">Tiada juz sepadan. · No juz matches.</p>
  return (
    <ul className="juz-grid">
      {juzNumbers.map((n) => {
        const ranges = juzIndex[String(n)] ?? []
        const first = ranges[0]
        const last = ranges.at(-1)
        const ch = chapters.find((c) => c.id === first?.s)
        return (
          <li key={n}>
            <Link to={`/juz/${n}`} className="juz-card" aria-label={`Juz ${n}, bermula ${ch?.name} ayat ${first?.f}`}>
              <span className="juz-n">{n}</span>
              <span className="juz-body">
                <span className="juz-title">Juz {n}</span>
                <span className="juz-from">{ch?.name} {first?.s}:{first?.f}</span>
                <span className="juz-meta">{ayahCount(ranges)} ayat · hingga {last?.s}:{last?.t}</span>
              </span>
              <span className="visually-hidden">{describeRanges(ranges, chapters)}</span>
            </Link>
          </li>
        )
      })}
    </ul>
  )
}
