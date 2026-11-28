import { useEffect, useRef, useState } from 'react'
import { useChapters } from '../hooks/useData.jsx'
import { useClock, usePlayer } from '../hooks/usePlayer.jsx'
import { useSettings } from '../hooks/useSettings.jsx'
import { itemShort } from '../lib/playlistItems.js'
import { effectiveRepeat } from '../lib/repeat.js'
import { fmtTime } from '../lib/text.js'
import { usePlaylist, usePlaylistActions } from '../hooks/usePlaylist.js'
import { ChevronUp, Next, Pause, Play, Prev, Repeat, Shuffle, SkipBack, SkipForward } from './Icons.jsx'
import PlaylistToggle from './PlaylistToggle.jsx'
import PlayerOptions from './PlayerOptions.jsx'

function Progress({ disabled }) {
  const { seek } = usePlayer()
  const t = useClock((c) => Math.floor(c.t))
  const dur = useClock((c) => Math.floor(c.dur))
  return (
    <div className="progress-wrap">
      <input className="progress" type="range" min="0" max={Math.max(1, dur)} step="1" value={Math.min(t, Math.max(1, dur))}
        disabled={disabled || !dur} aria-label="Kedudukan dalam surah" aria-valuetext={`${fmtTime(t)} daripada ${fmtTime(dur)}`}
        onChange={(e) => seek(Number(e.target.value))} />
      <div className="progress-times" aria-hidden="true"><span>{fmtTime(t)}</span><span>{fmtTime(dur)}</span></div>
    </div>
  )
}

export default function PlayerBar() {
  const { ui, startPoint, toggle, next, prev, retry, reciters, plMode, plItem, plPosition, skipItem } = usePlayer()
  const pl = usePlaylist()
  const plAct = usePlaylistActions()
  const { settings } = useSettings()
  const { chapters } = useChapters()
  const [open, setOpen] = useState(false)
  const ref = useRef(null)

  const visible = ui.chapter != null || startPoint != null
  // publish the bar height so page content / scroll targets can clear it
  useEffect(() => {
    const root = document.documentElement
    if (!visible || !ref.current) { root.style.setProperty('--player-h', '0px'); return }
    const ro = new ResizeObserver(() => root.style.setProperty('--player-h', `${ref.current.offsetHeight}px`))
    ro.observe(ref.current)
    return () => { ro.disconnect(); root.style.setProperty('--player-h', '0px') }
  }, [visible])
  if (!visible) return null

  const chapter = chapters.find((c) => c.id === (ui.chapter ?? startPoint?.chapter))
  const reciter = reciters.list.find((r) => r.id === settings.reciterId)
  const idle = ui.chapter == null
  const rep = effectiveRepeat(settings.repeat, chapter?.id)
  const times = (n) => (n === Infinity ? '∞' : `${n}×`)
  const repLabel = rep.mode === 'ayah' ? `setiap ayat ${times(rep.count)}` : rep.mode === 'range' ? `ayat ${rep.from}${rep.to !== rep.from ? `–${rep.to}` : ''} ${times(rep.loops)}` : ''
  return (
    <section className={'player' + (ui.playing ? ' is-playing' : '')} aria-label="Pemain audio" ref={ref}>
      <Progress disabled={idle} />
      <div className="player-main">
        <div className="player-info" aria-live="off">
          <span className="player-title-row">
            {chapter && <PlaylistToggle id={chapter.id} name={chapter.name} className="pl-add-sm" />}
          <span className="player-title">
            {idle ? `${chapter?.name ?? ''}${startPoint ? ` · ayat ${startPoint.ayah}` : ''}` : `${chapter?.name ?? ''}${ui.ayah ? ` · ${ui.chapter}:${ui.ayah}` : ''}`}
          </span>
          </span>
          <span className="player-sub">
            {ui.loading ? 'Memuatkan audio…' : idle ? 'Tekan main untuk mula' : ui.degraded ? 'Penyegerakan ayat tiada untuk qari ini' : reciter?.name ?? 'Qari'}
            {repLabel && !idle && <b className="rep-badge" title="Mod ulangan aktif"> · ↻ {repLabel}</b>}
          </span>
        </div>
        <div className="controls">
          <button className="ctl" onClick={prev} disabled={idle || ui.degraded} aria-label="Ayat sebelum"><Prev /></button>
          <button className="ctl main" onClick={toggle} aria-label={ui.playing ? 'Jeda' : 'Main'}>{ui.playing ? <Pause /> : <Play />}</button>
          <button className="ctl" onClick={next} disabled={idle || ui.degraded} aria-label="Ayat seterusnya"><Next /></button>
          <button className={'ctl opts' + (open ? ' open' : '')} onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-controls="player-options" aria-label="Pilihan main audio"><ChevronUp /></button>
        </div>
      </div>
      {plMode && chapter && (
        <div className="pl-row-bar" role="group" aria-label="Kawalan Senarai Main">
          <button className="ctl sm" onClick={() => skipItem(-1)} aria-label="Surah sebelumnya dalam senarai"><SkipBack /></button>
          <span className="pl-label">Senarai main: {plPosition ? `${plPosition.pos}/${plPosition.total}` : `–/${pl.items.length}`} · {plItem ? itemShort(plItem, chapters.find((c) => c.id === plItem.surah)?.name ?? chapter.name) : chapter.name}</span>
          <button className={'ctl sm tog' + (pl.shuffle ? ' on' : '')} aria-pressed={pl.shuffle} onClick={() => plAct.setShuffle(!pl.shuffle)} aria-label="Rawak"><Shuffle /></button>
          <button className={'ctl sm tog' + (pl.repeat ? ' on' : '')} aria-pressed={pl.repeat} onClick={() => plAct.setRepeat(!pl.repeat)} aria-label="Ulang senarai"><Repeat /></button>
          <button className="ctl sm" onClick={() => skipItem(1)} aria-label="Surah seterusnya dalam senarai"><SkipForward /></button>
        </div>
      )}
      {ui.error && (
        <p className="player-error" role="alert">
          Audio tidak dapat dimuatkan sekarang. Teks &amp; terjemahan masih boleh dibaca.{' '}
          <button className="link-btn" onClick={retry}>Cuba lagi</button>
        </p>
      )}
      {reciters.status === 'error' && !ui.error && (
        <p className="player-error" role="status">
          Senarai qari tidak dapat dimuatkan — teks masih boleh dibaca. <button className="link-btn" onClick={reciters.retry}>Cuba lagi</button>
        </p>
      )}
      {open && <PlayerOptions id="player-options" chapter={chapter} />}
    </section>
  )
}
