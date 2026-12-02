import { Link } from 'react-router-dom'
import { useT } from '../i18n/I18nContext.jsx'
import { useTitle } from '../hooks/useTitle.js'

const WHAT = { page: 'nf.page', surah: 'nf.surah', juz: 'nf.juz', mushafPage: 'nf.mushafPage' }

/** what: 'page' (default) | 'surah' | 'juz' | 'mushafPage' */
export default function NotFound({ what = 'page' }) {
  const t = useT()
  useTitle(t('title.notFound'))
  return (
    <section className="notfound">
      <p className="eyebrow">404</p>
      <h1>{t('nf.heading', { what: t(WHAT[what] ?? WHAT.page) })}</h1>
      <p className="muted">{t('nf.text')}</p>
      <Link className="btn primary" to="/">{t('nf.back')}</Link>
    </section>
  )
}
