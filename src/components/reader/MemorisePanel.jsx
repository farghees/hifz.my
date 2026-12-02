import { useState } from 'react'
import { useProgress, useProgressActions } from '../../hooks/useProgress.js'
import { useT } from '../../i18n/I18nContext.jsx'
import { clampInt } from '../../lib/indexes.js'
import { surahStats } from '../../progress.js'
import { Leaf } from '../Icons.jsx'
import { useToast } from '../Toast.jsx'

/** Surah-level progress summary + "mark ayah range as memorised" (hafazan). */
export default function MemorisePanel({ ch }) {
  const t = useT()
  const stats = surahStats(useProgress(), ch.id)
  const { memorise } = useProgressActions()
  const toast = useToast()
  const [from, setFrom] = useState('1')
  const [to, setTo] = useState(String(ch.n))
  const range = () => {
    const a = clampInt(from, 1, ch.n)
    const b = clampInt(to, 1, ch.n)
    return a <= b ? [a, b] : [b, a]
  }
  const apply = (value) => {
    const [a, b] = range()
    memorise(ch.id, a, b, value)
    toast(t(value ? 'mem.toastOn' : 'mem.toastOff', { a, b }))
  }
  const pct = (n) => `${Math.round((n / ch.n) * 100)}%`
  return (
    <details className="memorise">
      <summary><Leaf /> {t('mem.summary')} <span className="summ-count">{t('mem.count', { m: stats.memorised, n: ch.n })}</span></summary>
      <div className="mem-body">
        <ul className="mem-stats">
          <li><span>{t('mem.read')}</span><b>{stats.read}</b><i style={{ '--w': pct(stats.read) }} /></li>
          <li><span>{t('mem.heard')}</span><b>{stats.listened}</b><i style={{ '--w': pct(stats.listened) }} /></li>
          <li><span>{t('mem.memorised')}</span><b>{stats.memorised}</b><i style={{ '--w': pct(stats.memorised) }} /></li>
        </ul>
        <div className="mem-form">
          <label>{t('mem.from')} <input className="input sm" inputMode="numeric" value={from} onChange={(e) => setFrom(e.target.value.replace(/\D/g, ''))} /></label>
          <label>{t('mem.to')} <input className="input sm" inputMode="numeric" value={to} onChange={(e) => setTo(e.target.value.replace(/\D/g, ''))} /></label>
          <button className="btn primary sm" onClick={() => apply(true)}>{t('mem.mark')}</button>
          <button className="btn sm" onClick={() => apply(false)}>{t('mem.unmark')}</button>
        </div>
      </div>
    </details>
  )
}
