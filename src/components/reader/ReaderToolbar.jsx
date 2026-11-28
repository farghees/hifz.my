import { useNavigate } from 'react-router-dom'
import { useSettings } from '../../hooks/useSettings.jsx'
import Bi from '../Bi.jsx'
import { Segmented } from '../Toggle.jsx'

export default function ReaderToolbar({ surah }) {
  const { settings, set } = useSettings()
  const navigate = useNavigate()
  return (
    <div className="toolbar" role="region" aria-label="Pilihan paparan">
      <Segmented label="Mod bacaan" value={settings.view} onChange={(v) => set({ view: v })}
        options={[{ value: 'verse', label: 'Ayat' }, { value: 'mushaf', label: 'Mushaf' }]} small />
      {settings.view === 'verse' && (
        <div className="chips" role="group" aria-label="Terjemahan">
          <button className={'chip-btn' + (settings.showMs ? ' on' : '')} aria-pressed={settings.showMs} onClick={() => set({ showMs: !settings.showMs })}>Melayu</button>
          <button className={'chip-btn' + (settings.showEn ? ' on' : '')} aria-pressed={settings.showEn} onClick={() => set({ showEn: !settings.showEn })}>English</button>
        </div>
      )}
      <div className="chips" role="group" aria-label="Bantuan mengaji">
        <button className={'chip-btn' + (settings.tajweed ? ' on' : '')} aria-pressed={settings.tajweed} onClick={() => set({ tajweed: !settings.tajweed })} title="Tajwid berwarna">Tajwid</button>
        <button className={'chip-btn' + (settings.wordAudio ? ' on' : '')} aria-pressed={settings.wordAudio} onClick={() => set({ wordAudio: !settings.wordAudio })} title="Ketik perkataan untuk dengar">Dengar kata</button>
      </div>
      {surah && (
        <label className="jump-select">
          <span><Bi ms="Ayat" en="Jump" /></span>
          <select className="select sm" value="" aria-label="Lompat ke ayat" onChange={(e) => e.target.value && navigate(`/surah/${surah.id}/${e.target.value}`)}>
            <option value="" disabled>Lompat ke…</option>
            {Array.from({ length: surah.n }, (_, i) => <option key={i} value={i + 1}>Ayat {i + 1}</option>)}
          </select>
        </label>
      )}
    </div>
  )
}
