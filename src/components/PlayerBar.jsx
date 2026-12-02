import { useEffect, useRef, useState } from 'react'
import { useChapters } from '../hooks/useData.jsx'
import { useClock, usePlayer } from '../hooks/usePlayer.jsx'
import { useSettings } from '../hooks/useSettings.jsx'
import { useT } from '../i18n/I18nContext.jsx'
import { itemShort } from '../lib/playlistItems.js'
import { effectiveRepeat } from '../lib/repeat.js'
import { fmtTime } from '../lib/text.js'
import { usePlaylist, usePlaylistActions } from '../hooks/usePlaylist.js'
import { ChevronUp, Next, Pause, Play, Prev, Repeat, Shuffle, SkipBack, SkipForward } from './Icons.jsx'
import PlaylistToggle from './PlaylistToggle.jsx'
import PlayerOptions from './PlayerOptions.jsx'

function Progress({ disabled }) {
  const t = useT()
  const { seek } = usePlayer()
  const cur = useClock((c) => Math.floor(c.t))
  const dur = useClock((c) => Math.floor(c.dur))
  return (
    <div className="progress-wrap">
      <input className="progress" type="range" min="0" max={Math.max(1, dur)} step="1" value={Math.min(cur, Math.max(1, dur))}
        disabled={disabled || !dur} aria-label={t('player.position')} aria-valuetext={t('player.positionText', { t: fmtTime(cur), d: fmtTime(dur) })}
        onChange={(e) => seek(Number(e.target.value))} />
      <div className="progress-times" aria-hidden="true"><span>{fmtTime(cur)}</span><span>{fmtTime(dur)}</span></div>
    </div>
  )
}

export default function PlayerBar() {
  const t = useT()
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
  const repLabel = rep.mode === 'ayah' ? t('player.repeatEach', { times: times(rep.count) }) : rep.mode === 'range' ? t('player.repeatRange', { range: `${rep.from}${rep.to !== rep.from ? `–${rep.to}` : ''}`, times: times(rep.loops) }) : ''
  return (
    <section className={'player' + (ui.playing ? ' is-playing' : '')} aria-label={t('player.label')} ref={ref}>
      <Progress disabled={idle} />
      <div className="player-main">
        <div className="player-info" aria-live="off">
          <span className="player-title-row">
            {chapter && <PlaylistToggle id={chapter.id} name={chapter.name} className="pl-add-sm" />}
          <span className="player-title">
            {idle ? (startPoint ? t('player.idleAyah', { name: chapter?.name ?? '', n: startPoint.ayah }) : chapter?.name ?? '') : `${chapter?.name ?? ''}${ui.ayah ? ` · ${ui.chapter}:${ui.ayah}` : ''}`}
          </span>
          </span>
          <span className="player-sub">
            {ui.loading ? t('player.loading') : idle ? t('player.pressPlay') : ui.degraded ? t('player.degraded') : reciter?.name ?? t('player.reciterFallback')}
            {repLabel && !idle && <b className="rep-badge" title={t('player.repeatBadge')}> · ↻ {repLabel}</b>}
          </span>
        </div>
        <div className="controls">
          <button className="ctl" onClick={prev} disabled={idle || ui.degraded} aria-label={t('player.prev')}><Prev /></button>
          <button className="ctl main" onClick={toggle} aria-label={ui.playing ? t('player.pause') : t('player.play')}>{ui.playing ? <Pause /> : <Play />}</button>
          <button className="ctl" onClick={next} disabled={idle || ui.degraded} aria-label={t('player.next')}><Next /></button>
          <button className={'ctl opts' + (open ? ' open' : '')} onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-controls="player-options" aria-label={t('player.options')}><ChevronUp /></button>
        </div>
      </div>
      {plMode && chapter && (
        <div className="pl-row-bar" role="group" aria-label={t('player.plGroup')}>
          <button className="ctl sm" onClick={() => skipItem(-1)} aria-label={t('player.plPrev')}><SkipBack /></button>
          <span className="pl-label">{t('player.plStatus', { pos: plPosition ? plPosition.pos : '–', total: plPosition ? plPosition.total : pl.items.length, name: plItem ? itemShort(plItem, chapters.find((c) => c.id === plItem.surah)?.name ?? chapter.name) : chapter.name })}</span>
          <button className={'ctl sm tog' + (pl.shuffle ? ' on' : '')} aria-pressed={pl.shuffle} onClick={() => plAct.setShuffle(!pl.shuffle)} aria-label={t('player.shuffle')}><Shuffle /></button>
          <button className={'ctl sm tog' + (pl.repeat ? ' on' : '')} aria-pressed={pl.repeat} onClick={() => plAct.setRepeat(!pl.repeat)} aria-label={t('player.repeatList')}><Repeat /></button>
          <button className="ctl sm" onClick={() => skipItem(1)} aria-label={t('player.plNext')}><SkipForward /></button>
        </div>
      )}
      {ui.error && (
        <p className="player-error" role="alert">
          {t('player.audioError')}{' '}
          <button className="link-btn" onClick={retry}>{t('common.retry')}</button>
        </p>
      )}
      {reciters.status === 'error' && !ui.error && (
        <p className="player-error" role="status">
          {t('player.recitersError')} <button className="link-btn" onClick={reciters.retry}>{t('common.retry')}</button>
        </p>
      )}
      {open && <PlayerOptions id="player-options" chapter={chapter} />}
    </section>
  )
}
