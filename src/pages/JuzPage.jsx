import { Link, useParams } from 'react-router-dom'
import Reader from '../components/reader/Reader.jsx'
import { useChapters, useJuzIndex } from '../hooks/useData.jsx'
import { useTitle } from '../hooks/useTitle.js'
import { useT } from '../i18n/I18nContext.jsx'
import { describeRanges, TOTAL_JUZ } from '../lib/indexes.js'
import NotFound from './NotFound.jsx'

export default function JuzPage() {
  const { n: raw } = useParams()
  const n = /^\d+$/.test(raw) ? Number(raw) : 0
  const { chapters } = useChapters()
  const juz = useJuzIndex()
  const t = useT()
  useTitle(t('title.juz', { n }))
  if (n < 1 || n > TOTAL_JUZ) return <NotFound what="juz" />
  if (juz.status !== 'ok') {
    return juz.status === 'error'
      ? <div className="notice" role="alert"><p>{t('home.juzError')}</p><button className="btn" onClick={juz.reload}>{t('common.retry')}</button></div>
      : <div className="skeleton" aria-busy="true"><i /><i /><i /></div>
  }
  const ranges = juz.data[String(n)] ?? []
  const header = (
    <header className="view-head">
      <p className="eyebrow">{t('juz.eyebrow')}</p>
      <h1>{t('juz.heading', { n })}</h1>
      <p className="muted">{describeRanges(ranges, chapters)}</p>
      <p className="muted small"><Link to="/?tab=juz">{t('juz.all')}</Link></p>
    </header>
  )
  const link = (to, sub) => (to >= 1 && to <= TOTAL_JUZ ? { to: `/juz/${to}`, label: t('juz.heading', { n: to }), sub } : null)
  return <Reader kind="juz" id={n} ranges={ranges} target={null} header={header} pager={{ prev: link(n - 1, t('juz.prev')), next: link(n + 1, t('juz.next')), label: t('juz.nav') }} />
}
