import { Link, useParams } from 'react-router-dom'
import Reader from '../components/reader/Reader.jsx'
import { useChapters, usePageIndex } from '../hooks/useData.jsx'
import { useTitle } from '../hooks/useTitle.js'
import { useT } from '../i18n/I18nContext.jsx'
import { describeRanges, TOTAL_PAGES } from '../lib/indexes.js'
import NotFound from './NotFound.jsx'

export default function MushafPage() {
  const { n: raw } = useParams()
  const n = /^\d+$/.test(raw) ? Number(raw) : 0
  const { chapters } = useChapters()
  const pages = usePageIndex()
  const t = useT()
  useTitle(t('title.page', { n }))
  if (n < 1 || n > TOTAL_PAGES) return <NotFound what="mushafPage" />
  if (pages.status !== 'ok') {
    return pages.status === 'error'
      ? <div className="notice" role="alert"><p>{t('reader.error')}</p><button className="btn" onClick={pages.reload}>{t('common.retry')}</button></div>
      : <div className="skeleton" aria-busy="true"><i /><i /><i /></div>
  }
  const ranges = pages.data[String(n)] ?? []
  const header = (
    <header className="view-head">
      <p className="eyebrow">{t('page.eyebrow')}</p>
      <h1>{t('page.heading', { n })}</h1>
      <p className="muted">{describeRanges(ranges, chapters)}</p>
      <p className="muted small"><Link to="/">{t('page.all')}</Link></p>
    </header>
  )
  const link = (to, sub) => (to >= 1 && to <= TOTAL_PAGES ? { to: `/page/${to}`, label: t('page.pagerLabel', { n: to }), sub } : null)
  return <Reader kind="page" id={n} ranges={ranges} target={null} header={header} pager={{ prev: link(n - 1, t('page.prev')), next: link(n + 1, t('page.next')), label: t('page.nav') }} />
}
