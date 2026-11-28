import { useSettings, SPEEDS } from '../hooks/useSettings.jsx'
import { usePlayer } from '../hooks/usePlayer.jsx'
import { usePlaylistActions } from '../hooks/usePlaylist.js'
import { formatAyahRange } from '../lib/excerpt.js'
import { AYAH_COUNTS, normalizeRepeat, RANGE_LOOPS } from '../lib/repeat.js'
import ReciterSelect from './ReciterSelect.jsx'
import { Segmented, Switch } from './Toggle.jsx'
import { useToast } from './Toast.jsx'

const label = (n) => (n === Infinity ? '∞' : `${n}×`)

export default function PlayerOptions({ id, chapter }) {
  const { settings, set } = useSettings()
  const { ui } = usePlayer()
  const plAct = usePlaylistActions()
  const toast = useToast()
  const rep = settings.repeat
  const max = chapter?.n ?? 286
  const currentAyah = ui.ayah ?? 1
  const patch = (p) => set((s) => ({ repeat: normalizeRepeat({ ...s.repeat, ...p }, max) }))
  const setMode = (mode) => {
    if (mode === 'range') patch({ mode, chapter: chapter?.id ?? null, from: currentAyah, to: Math.min(max, currentAyah + 2) })
    else patch({ mode })
  }
  const numField = (key) => (
    <input className="input sm" inputMode="numeric" value={rep[key]} aria-label={key === 'from' ? 'Dari ayat' : 'Hingga ayat'}
      onChange={(e) => patch({ [key]: Number(e.target.value.replace(/\D/g, '')) || 1 })} />
  )
  const saveLoop = () => {
    if (!chapter) return
    const added = plAct.addRange(chapter.id, rep.from, rep.to)
    const name = `${chapter.name} ${formatAyahRange(rep.from, rep.to)}`
    toast(added ? `${name} ditambah ke Senarai Main` : `${name} sudah ada dalam Senarai Main`)
  }
  return (
    <div className="player-options" id={id}>
      <div className="opt-row">
        <span className="opt-label">Kelajuan</span>
        <Segmented small label="Kelajuan" value={settings.speed} onChange={(v) => set({ speed: v })} options={SPEEDS.map((s) => ({ value: s, label: `${s}×` }))} />
      </div>

      <div className="opt-row">
        <span className="opt-label">Ulang</span>
        <Segmented small label="Mod ulangan" value={rep.mode} onChange={setMode}
          options={[{ value: 'off', label: 'Mati' }, { value: 'ayah', label: 'Setiap ayat' }, { value: 'range', label: 'Julat' }]} />
      </div>

      {rep.mode === 'ayah' && (
        <div className="opt-row">
          <span className="opt-label">Kali</span>
          <Segmented small label="Bilangan ulangan" value={rep.count} onChange={(v) => patch({ count: v })} options={AYAH_COUNTS.map((n) => ({ value: n, label: label(n) }))} />
        </div>
      )}

      {rep.mode === 'range' && (
        <>
          <div className="opt-row">
            <span className="opt-label">Ayat</span>
            <div className="range-inputs">{numField('from')}<span aria-hidden="true">–</span>{numField('to')}
              <small>/ {max}</small>
              <button className="btn sm" onClick={() => patch({ from: currentAyah, to: Math.min(max, currentAyah + 2) })}>Dari ayat semasa</button>
            </div>
          </div>
          <div className="opt-row">
            <span className="opt-label" />
            <button className="btn sm" onClick={saveLoop}>Simpan ke Senarai Main</button>
          </div>
          <div className="opt-row">
            <span className="opt-label">Kali</span>
            <Segmented small label="Bilangan gelung" value={rep.loops} onChange={(v) => patch({ loops: v })} options={RANGE_LOOPS.map((n) => ({ value: n, label: label(n) }))} />
          </div>
        </>
      )}

      <Switch label="Ikut ayat (auto-skrol)" checked={settings.follow} onChange={(v) => set({ follow: v })} />
      <Switch label="Surah seterusnya secara automatik" checked={settings.autoAdvance} onChange={(v) => set({ autoAdvance: v })} />
      <div className="opt-row opt-qari">
        <label className="opt-label" htmlFor="qari-player">Qari</label>
        <ReciterSelect id="qari-player" />
      </div>
    </div>
  )
}
