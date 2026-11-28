import { Link } from 'react-router-dom'
import { useChapters } from '../../hooks/useData.jsx'
import { listBookmarks } from '../../progress.js'
import { useProgress } from '../../hooks/useProgress.js'

export default function BookmarkList() {
  const { chapters } = useChapters()
  const items = listBookmarks(useProgress())
  if (!items.length) return <p className="empty">Belum ada penanda. Ketik ikon penanda pada mana-mana ayat. · No bookmarks yet.</p>
  return (
    <ul className="bm-list">
      {items.map((b) => {
        const c = chapters.find((x) => x.id === b.surah)
        return (
          <li key={b.key}>
            <Link to={`/surah/${b.surah}/${b.ayah}`} className="bm-item">
              <strong>{c?.name}</strong>
              <span>ayat {b.ayah}</span>
              <span className="muted small">{new Date(b.t).toLocaleDateString('ms-MY')}</span>
            </Link>
          </li>
        )
      })}
    </ul>
  )
}
