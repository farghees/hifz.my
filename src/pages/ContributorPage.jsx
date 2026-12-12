import { SPECIAL_CONTRIBUTORS } from '../lib/contributors.js'
import { useT } from '../i18n/I18nContext.jsx'
import { useTitle } from '../hooks/useTitle.js'

export default function ContributorPage() {
  const t = useT()
  useTitle(t('title.contributor'))
  return (
    <section className="contributor-page">
      <header className="view-head">
        <h1>{t('title.contributor')}</h1>
      </header>
      <h2>{t('contributor.special')}</h2>
      <ol className="contributors">
        {SPECIAL_CONTRIBUTORS.map((name) => <li key={name}>{name}</li>)}
      </ol>
    </section>
  )
}
