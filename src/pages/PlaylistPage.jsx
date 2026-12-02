import PlaylistPanel from '../components/playlist/PlaylistPanel.jsx'
import { useT } from '../i18n/I18nContext.jsx'
import { useTitle } from '../hooks/useTitle.js'

export default function PlaylistPage() {
  const t = useT()
  useTitle(t('title.playlist'))
  return (
    <section className="playlist-page">
      <header className="view-head">
        <p className="eyebrow">{t('pl.eyebrow')}</p>
        <h1>{t('pl.title')}</h1>
        <p className="muted">{t('pl.lead')}</p>
      </header>
      <PlaylistPanel />
    </section>
  )
}
