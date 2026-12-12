import { Link } from 'react-router-dom'
import { useT } from '../i18n/I18nContext.jsx'

export default function Footer() {
  const t = useT()
  return (
    <footer className="site-footer">
      <div className="ornament" aria-hidden="true" />
      <p>
        {t('footer.credits')}{' '}
        <a href="https://quran.com" target="_blank" rel="noopener noreferrer">Quran.com</a> /{' '}
        <a href="https://api-docs.quran.foundation" target="_blank" rel="noopener noreferrer">Quran Foundation API</a>,{' '}
        <a href="https://quranicaudio.com" target="_blank" rel="noopener noreferrer">QuranicAudio</a>
      </p>
      <p className="muted small">
        {t('footer.translations')}
      </p>
      <p><Link to="/contributor">{t('title.contributor')}</Link></p>
    </footer>
  )
}
