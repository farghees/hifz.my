import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { fetchDuration, fetchTrack } from '../../lib/api.js'
import { isRange, itemTitle, rangeDurationMs, rangeText } from '../../lib/playlistItems.js'
import { formatDuration, STARTER, starterOffered, totalDuration } from '../../lib/playlistLogic.js'
import { useChapters } from '../../hooks/useData.jsx'
import { ayahParam } from '../../lib/excerpt.js'
import { useAuth } from '../../hooks/useAuth.jsx'
import { usePlayer } from '../../hooks/usePlayer.jsx'
import { usePlaylist, usePlaylistActions } from '../../hooks/usePlaylist.js'
import { useSettings } from '../../hooks/useSettings.jsx'
import { useLang, useT } from '../../i18n/I18nContext.jsx'
import { surahMeaning } from '../../i18n/meaning.js'
import { ArrowDown, ArrowUp, Grip, ListMusic, Play, Shuffle, Trash } from '../Icons.jsx'
import { Repeat } from '../Icons.jsx'
import SignInPrompt from '../SignInPrompt.jsx'
import StarBadge from '../StarBadge.jsx'
import { useToast } from '../Toast.jsx'

/**
 * Audio durations (ms) per playlist item id for the chosen reciter; fills in as the requests resolve.
 * A surah: the cheap duration request. An excerpt: from the verse timings (null/absent when unknown).
 */
function useDurations(items, reciterId) {
  const [map, setMap] = useState({})
  const key = items.map((i) => i.id).join(',') + '|' + reciterId
  useEffect(() => {
    let live = true
    setMap({})
    const put = (id, d) => live && Number.isFinite(d) && setMap((m) => ({ ...m, [id]: d }))
    items.forEach((it) => {
      if (isRange(it)) fetchTrack(reciterId, it.surah).then((tr) => put(it.id, rangeDurationMs(tr.timings, it.from, it.to)), () => {})
      else fetchDuration(reciterId, it.surah).then((d) => put(it.id, d), () => {})
    })
    return () => { live = false }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])
  return map
}

export default function PlaylistPanel() {
  const t = useT()
  const { lang } = useLang()
  const { chapters } = useChapters()
  const pl = usePlaylist()
  const act = usePlaylistActions()
  const { settings } = useSettings()
  const { plMode, plItem, playPlaylist, toggle } = usePlayer()
  const toast = useToast()
  const { user, syncStatus } = useAuth()
  const [drag, setDrag] = useState({ from: null, over: null })
  const [confirmClear, setConfirmClear] = useState(false)
  const durations = useDurations(pl.items, settings.reciterId)
  const ranges = pl.items.filter(isRange).length
  const total = pl.items.length ? totalDuration(pl.items, durations) : null
  const nameOf = (id) => chapters.find((c) => c.id === id)
  useEffect(() => { if (!confirmClear) return; const t = setTimeout(() => setConfirmClear(false), 4000); return () => clearTimeout(t) }, [confirmClear])

  const hints = (
    <div className="pl-hints">
      <p className="pl-tip">{t('pl.tip')}</p>
      <SignInPrompt spot="playlist" />
    </div>
  )

  if (!pl.items.length) {
    return (
      <div className="pl-empty">
        {hints}
        <ListMusic width={36} height={36} />
        <h2>{t('pl.emptyTitle')}</h2>
        <p className="muted">{t('pl.emptyText')}</p>
        {starterOffered(pl, { signedIn: Boolean(user), syncStatus }) && (
          <div className="pl-starter">
            <p className="eyebrow">{t('pl.starterTitle')}</p>
            <ul>{STARTER.map((item) => <li key={item.id}><StarBadge n={item.surah} small />{itemTitle(item, nameOf(item.surah)?.name, t)}</li>)}</ul>
            <div className="pl-starter-actions">
              <button className="btn primary" onClick={() => { act.addStarter(); toast(t('pl.starterAdded')) }}>{t('pl.starterAdd')}</button>
              <button className="btn" onClick={act.dismissStarter}>{t('pl.starterNo')}</button>
            </div>
          </div>
        )}
        <Link className="btn" to="/">{t('pl.pickSurah')}</Link>
      </div>
    )
  }

  const drop = (to) => { if (drag.from != null && to != null) act.move(drag.from, to); setDrag({ from: null, over: null }) }
  return (
    <div className="pl">
      {hints}
      <div className="pl-bar">
        <button className="btn primary" onClick={() => playPlaylist()}><Play width={18} height={18} /> {t('pl.playAll')}</button>
        <button className={'chip-btn' + (pl.shuffle ? ' on' : '')} aria-pressed={pl.shuffle} onClick={() => act.setShuffle(!pl.shuffle)}><Shuffle width={16} height={16} /> {t('pl.shuffle')}</button>
        <button className={'chip-btn' + (pl.repeat ? ' on' : '')} aria-pressed={pl.repeat} onClick={() => act.setRepeat(!pl.repeat)}><Repeat width={16} height={16} /> {t('pl.repeat')}</button>
        {confirmClear
          ? <button className="btn danger sm" onClick={() => { act.clear(); setConfirmClear(false) }}>{t('pl.clearConfirm')}</button>
          : <button className="btn sm" onClick={() => setConfirmClear(true)}><Trash width={16} height={16} /> {t('pl.clear')}</button>}
      </div>
      <p className="pl-summary muted">
        {[t('pl.countSurahs', { n: pl.items.length - ranges }), ranges > 0 && t('pl.countExcerpts', { n: ranges }), total != null && t('pl.total', { time: formatDuration(total, t) })].filter(Boolean).join(' · ')}
        {' · '}<Grip width={14} height={14} className="inline-icon" /> {t('pl.reorderHint')}
      </p>
      <ol className="pl-list" aria-label={t('pl.listLabel')}>
        {pl.items.map((item, i) => {
          const c = nameOf(item.surah)
          const title = itemTitle(item, c?.name, t)
          const range = isRange(item)
          const current = plMode && plItem?.id === item.id
          const dur = durations[item.id]
          return (
            <li key={item.id} data-id={item.id} data-surah={item.surah} draggable
              className={'pl-row' + (range ? ' is-range' : '') + (current ? ' current' : '') + (drag.from === i ? ' dragging' : '') + (drag.over === i && drag.from !== i ? ' over' : '')}
              onDragStart={(e) => { setDrag({ from: i, over: i }); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', item.id) }}
              onDragOver={(e) => { e.preventDefault(); if (drag.over !== i) setDrag((d) => ({ ...d, over: i })) }}
              onDrop={(e) => { e.preventDefault(); drop(i) }}
              onDragEnd={() => setDrag({ from: null, over: null })}>
              <span className="pl-grip" aria-hidden="true"><Grip /></span>
              <StarBadge n={item.surah} small />
              <Link to={range ? `/surah/${item.surah}/${ayahParam(item.from, item.to)}` : `/surah/${item.surah}`} className="pl-name">
                <strong>{c?.name}{range && <span className="pl-sub-range"> · {rangeText(item.from, item.to, t)}</span>}</strong>
                <span className="muted small">{c && surahMeaning(c, lang)} · {t('surah.verses', { n: range ? item.to - item.from + 1 : c?.n })} · {Number.isFinite(dur) ? formatDuration(dur, t) : t('common.dash')}</span>
              </Link>
              <span className="pl-ar" lang="ar" dir="rtl">{c?.ar}</span>
              <span className="pl-actions">
                <button className="act" onClick={() => (current ? toggle() : playPlaylist(item.id))} aria-label={t('pl.rowPlay', { title })}><Play /></button>
                <button className="act" disabled={i === 0} onClick={() => act.move(i, i - 1)} aria-label={t('pl.rowUp', { title })}><ArrowUp /></button>
                <button className="act" disabled={i === pl.items.length - 1} onClick={() => act.move(i, i + 1)} aria-label={t('pl.rowDown', { title })}><ArrowDown /></button>
                <button className="act" onClick={() => act.remove(item.id)} aria-label={t('pl.rowRemove', { title })}><Trash /></button>
              </span>
            </li>
          )
        })}
      </ol>
    </div>
  )
}
