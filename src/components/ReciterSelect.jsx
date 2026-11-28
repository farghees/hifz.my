import { reciterLabel } from '../lib/api.js'
import { usePlayer } from '../hooks/usePlayer.jsx'
import { useSettings } from '../hooks/useSettings.jsx'

/** Qari picker: native <select> (accessible + great on mobile) showing "Name · Style". */
export default function ReciterSelect({ id = 'qari-select' }) {
  const { settings, set } = useSettings()
  const { reciters } = usePlayer()
  const { list, status, retry } = reciters

  if (status === 'error') {
    return (
      <div className="notice" role="alert">
        <p>Senarai qari tidak dapat dimuatkan. Teks Al-Quran masih boleh dibaca seperti biasa.</p>
        <p className="notice-en" lang="en">The reciter list could not be loaded. The text is still fully readable.</p>
        <button className="btn sm" onClick={retry}>Cuba lagi</button>
      </div>
    )
  }
  const known = list.some((r) => r.id === settings.reciterId)
  return (
    <select id={id} className="select" value={known ? settings.reciterId : ''} disabled={status === 'loading'}
      onChange={(e) => set({ reciterId: Number(e.target.value) })} aria-label="Qari">
      {status === 'loading' && <option value="">Memuatkan qari…</option>}
      {!known && status === 'ok' && <option value="" disabled>Pilih qari</option>}
      {list.map((r) => <option key={r.id} value={r.id}>{reciterLabel(r, list)}</option>)}
    </select>
  )
}
