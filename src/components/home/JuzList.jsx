import { Link } from 'react-router-dom'
import { describeRanges, ayahCount } from '../../lib/indexes.js'
import { useLang, useT } from '../../i18n/I18nContext.jsx'

export default function JuzList({ juzIndex, chapters, juzNumbers }) {
  const t = useT()
  if (!juzNumbers.length) return <p className="empty">{t('juz.none')}</p>
  return (
    <ul className="juz-grid">
      {juzNumbers.map((n) => {
        const ranges = juzIndex[String(n)] ?? []
        const first = ranges[0]
        const last = ranges.at(-1)
        const ch = chapters.find((c) => c.id === first?.s)
        return (
          <li key={n}>
            <Link to={`/juz/${n}`} className="juz-card" aria-label={t('juz.cardLabel', { n, name: ch?.name, f: first?.f })}>
              <span className="juz-n">{n}</span>
              <span className="juz-body">
                <span className="juz-title">{t('juz.heading', { n })}</span>
                <span className="juz-from">{ch?.name} {first?.s}:{first?.f}</span>
                <span className="juz-meta">{t('juz.meta', { verses: t('surah.verses', { n: ayahCount(ranges) }), s: last?.s, t: last?.t })}</span>
              </span>
              <span className="visually-hidden">{describeRanges(ranges, chapters)}</span>
            </Link>
          </li>
        )
      })}
    </ul>
  )
}
