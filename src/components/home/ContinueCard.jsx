import { Link } from 'react-router-dom'
import { useChapters } from '../../hooks/useData.jsx'
import { useProgress } from '../../hooks/useProgress.js'
import { totals } from '../../progress.js'
import { TOTAL_AYAHS } from '../../lib/indexes.js'
import Bi from '../Bi.jsx'
import { ChevronRight } from '../Icons.jsx'

const pct = (n) => `${Math.min(100, (n / TOTAL_AYAHS) * 100).toFixed(1)}%`

export default function ContinueCard() {
  const { chapters } = useChapters()
  const p = useProgress()
  const t = totals(p)
  const lr = p.lastRead
  const ch = lr && chapters.find((c) => c.id === lr.surah)
  return (
    <div className="continue">
      <div className="continue-main">
        <p className="eyebrow"><Bi ms="Sambung bacaan" en="Continue reading" /></p>
        {ch ? (
          <Link className="continue-link" to={`/surah/${lr.surah}/${lr.ayah}`}>
            <span className="continue-name">{ch.name}</span>
            <span className="continue-meta">ayat {lr.ayah} / {ch.n} · {lr.via === 'listen' ? 'didengar' : 'dibaca'}</span>
            <span className="continue-go" aria-hidden="true"><ChevronRight /></span>
          </Link>
        ) : (
          <Link className="continue-link" to="/surah/1">
            <span className="continue-name">Mulakan dengan Al-Fatihah</span>
            <span className="continue-meta">Belum ada bacaan direkodkan</span>
            <span className="continue-go" aria-hidden="true"><ChevronRight /></span>
          </Link>
        )}
      </div>
      <dl className="stats" aria-label="Kemajuan anda">
        {[['Dibaca', 'Read', t.read, 'read'], ['Didengar', 'Heard', t.listened, 'heard'], ['Dihafal', 'Memorised', t.memorised, 'mem']].map(([ms, en, n, k]) => (
          <div key={k} className={`stat stat-${k}`}>
            <dt><Bi ms={ms} en={en} /></dt>
            <dd>{n.toLocaleString('ms-MY')}<small> / {TOTAL_AYAHS.toLocaleString('ms-MY')}</small></dd>
            <span className="stat-bar" aria-hidden="true"><i style={{ width: pct(n) }} /></span>
          </div>
        ))}
      </dl>
    </div>
  )
}
