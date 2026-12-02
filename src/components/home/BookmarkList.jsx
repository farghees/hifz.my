import { Link } from 'react-router-dom'
import { useChapters } from '../../hooks/useData.jsx'
import { useLang, useT } from '../../i18n/I18nContext.jsx'
import { ayahParam, formatAyahRange } from '../../lib/excerpt.js'
import { listBookmarks } from '../../progress.js'
import { useProgress } from '../../hooks/useProgress.js'

export default function BookmarkList() {
  const t = useT()
  const { locale } = useLang()
  const { chapters } = useChapters()
  const items = listBookmarks(useProgress())
  if (!items.length) return <p className="empty">{t('bookmarks.empty')}</p>
  return (
    <ul className="bm-list">
      {items.map((b) => {
        const c = chapters.find((x) => x.id === b.surah)
        return (
          <li key={b.key}>
            <Link to={`/surah/${b.surah}/${ayahParam(b.from, b.to)}`} className="bm-item">
              <strong>{c?.name}</strong>
              <span>{b.surah}:{formatAyahRange(b.from, b.to)}</span>
              <span className="muted small">{new Date(b.t).toLocaleDateString(locale)}</span>
            </Link>
          </li>
        )
      })}
    </ul>
  )
}
