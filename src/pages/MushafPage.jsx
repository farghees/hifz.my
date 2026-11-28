import { Link, useParams } from 'react-router-dom'
import Reader from '../components/reader/Reader.jsx'
import { useChapters, usePageIndex } from '../hooks/useData.jsx'
import { useTitle } from '../hooks/useTitle.js'
import { describeRanges, TOTAL_PAGES } from '../lib/indexes.js'
import NotFound from './NotFound.jsx'

export default function MushafPage() {
  const { n: raw } = useParams()
  const n = /^\d+$/.test(raw) ? Number(raw) : 0
  const { chapters } = useChapters()
  const pages = usePageIndex()
  useTitle(`Muka surat ${n}`)
  if (n < 1 || n > TOTAL_PAGES) return <NotFound what="Muka surat" />
  if (pages.status !== 'ok') {
    return pages.status === 'error'
      ? <div className="notice" role="alert"><p>Indeks muka surat tidak dapat dimuatkan.</p><button className="btn" onClick={pages.reload}>Cuba lagi</button></div>
      : <div className="skeleton" aria-busy="true"><i /><i /><i /></div>
  }
  const ranges = pages.data[String(n)] ?? []
  const header = (
    <header className="view-head">
      <p className="eyebrow">Muka surat</p>
      <h1>Muka surat {n}</h1>
      <p className="muted">{describeRanges(ranges, chapters)}</p>
      <p className="muted small"><Link to="/">← Senarai surah</Link></p>
    </header>
  )
  const link = (to, sub) => (to >= 1 && to <= TOTAL_PAGES ? { to: `/page/${to}`, label: `Muka ${to}`, sub } : null)
  return <Reader kind="page" id={n} ranges={ranges} target={null} header={header} pager={{ prev: link(n - 1, 'Sebelum'), next: link(n + 1, 'Seterusnya'), label: 'Navigasi muka surat' }} />
}
