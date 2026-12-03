import { Link } from 'react-router-dom'
import { useChapters } from '../../hooks/useData.jsx'
import { useLang, useT } from '../../i18n/I18nContext.jsx'
import { useProgress } from '../../hooks/useProgress.js'
import { totals } from '../../progress.js'
import { TOTAL_AYAHS } from '../../lib/indexes.js'
import { ChevronRight } from '../Icons.jsx'
import SignInPrompt from '../SignInPrompt.jsx'

const pct = (n) => `${Math.min(100, (n / TOTAL_AYAHS) * 100).toFixed(1)}%`

export default function ContinueCard() {
  const t = useT()
  const { locale } = useLang()
  const { chapters } = useChapters()
  const p = useProgress()
  const tot = totals(p)
  const lr = p.lastRead
  const ch = lr && chapters.find((c) => c.id === lr.surah)
  return (
    <div className="continue">
      <div className="continue-main">
        <p className="eyebrow">{t('continue.eyebrow')}</p>
        {ch ? (
          <Link className="continue-link" to={`/surah/${lr.surah}/${lr.ayah}`}>
            <span className="continue-name">{ch.name}</span>
            <span className="continue-meta">{t('continue.meta', { ayah: lr.ayah, n: ch.n, via: t(lr.via === 'listen' ? 'continue.viaListen' : 'continue.viaRead') })}</span>
            <span className="continue-go" aria-hidden="true"><ChevronRight /></span>
          </Link>
        ) : (
          <Link className="continue-link" to="/surah/1">
            <span className="continue-name">{t('continue.startName')}</span>
            <span className="continue-meta">{t('continue.startMeta')}</span>
            <span className="continue-go" aria-hidden="true"><ChevronRight /></span>
          </Link>
        )}
      </div>
      <dl className="stats" aria-label={t('stats.label')}>
        {[['stats.read', tot.read, 'read'], ['stats.heard', tot.listened, 'heard'], ['stats.memorised', tot.memorised, 'mem']].map(([label, n, k]) => (
          <div key={k} className={`stat stat-${k}`}>
            <dt>{t(label)}</dt>
            <dd>{n.toLocaleString(locale)}<small> / {TOTAL_AYAHS.toLocaleString(locale)}</small></dd>
            <span className="stat-bar" aria-hidden="true"><i style={{ width: pct(n) }} /></span>
          </div>
        ))}
      </dl>
      <SignInPrompt spot="home" />
    </div>
  )
}
