import { Link, useParams } from 'react-router-dom'
import Reader from '../components/reader/Reader.jsx'
import { useChapters, useJuzIndex } from '../hooks/useData.jsx'
import { useTitle } from '../hooks/useTitle.js'
import { describeRanges, TOTAL_JUZ } from '../lib/indexes.js'
import NotFound from './NotFound.jsx'

export default function JuzPage() {
  const { n: raw } = useParams()
  const n = /^\d+$/.test(raw) ? Number(raw) : 0
  const { chapters } = useChapters()
  const juz = useJuzIndex()
  useTitle(`Juz ${n}`)
  if (n < 1 || n > TOTAL_JUZ) return <NotFound what="Juz" />
  if (juz.status !== 'ok') {
    return juz.status === 'error'
      ? <div className="notice" role="alert"><p>Indeks juz tidak dapat dimuatkan.</p><button className="btn" onClick={juz.reload}>Cuba lagi</button></div>
      : <div className="skeleton" aria-busy="true"><i /><i /><i /></div>
  }
  const ranges = juz.data[String(n)] ?? []
  const header = (
    <header className="view-head">
      <p className="eyebrow">Juz</p>
      <h1>Juz {n}</h1>
      <p className="muted">{describeRanges(ranges, chapters)}</p>
      <p className="muted small"><Link to="/?tab=juz">← Semua juz</Link></p>
    </header>
  )
  const link = (to, sub) => (to >= 1 && to <= TOTAL_JUZ ? { to: `/juz/${to}`, label: `Juz ${to}`, sub } : null)
  return <Reader kind="juz" id={n} ranges={ranges} target={null} header={header} pager={{ prev: link(n - 1, 'Juz sebelum'), next: link(n + 1, 'Juz seterusnya'), label: 'Navigasi juz' }} />
}
