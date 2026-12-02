import { reciterLabel } from '../lib/api.js'
import { usePlayer } from '../hooks/usePlayer.jsx'
import { useSettings } from '../hooks/useSettings.jsx'
import { useT } from '../i18n/I18nContext.jsx'

/** Qari picker: native <select> (accessible + great on mobile) showing "Name · Style". */
export default function ReciterSelect({ id = 'qari-select' }) {
  const t = useT()
  const { settings, set } = useSettings()
  const { reciters } = usePlayer()
  const { list, status, retry } = reciters

  if (status === 'error') {
    return (
      <div className="notice" role="alert">
        <p>{t('reciter.loadError')}</p>
        <button className="btn sm" onClick={retry}>{t('common.retry')}</button>
      </div>
    )
  }
  const known = list.some((r) => r.id === settings.reciterId)
  return (
    <select id={id} className="select" value={known ? settings.reciterId : ''} disabled={status === 'loading'}
      onChange={(e) => set({ reciterId: Number(e.target.value) })} aria-label={t('settings.reciter')}>
      {status === 'loading' && <option value="">{t('reciter.loading')}</option>}
      {!known && status === 'ok' && <option value="" disabled>{t('reciter.pick')}</option>}
      {list.map((r) => <option key={r.id} value={r.id}>{reciterLabel(r, list)}</option>)}
    </select>
  )
}
