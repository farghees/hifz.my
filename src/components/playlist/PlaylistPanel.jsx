import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { fetchDuration } from '../../lib/api.js'
import { formatDuration, STARTER, totalDuration } from '../../lib/playlistLogic.js'
import { useChapters } from '../../hooks/useData.jsx'
import { usePlayer } from '../../hooks/usePlayer.jsx'
import { usePlaylist, usePlaylistActions } from '../../hooks/usePlaylist.js'
import { useSettings } from '../../hooks/useSettings.jsx'
import { ArrowDown, ArrowUp, Grip, ListMusic, Play, Shuffle, Trash } from '../Icons.jsx'
import { Repeat } from '../Icons.jsx'
import StarBadge from '../StarBadge.jsx'
import { useToast } from '../Toast.jsx'

/** Per-surah audio durations (ms) for the chosen reciter; fills in as the cheap requests resolve. */
function useDurations(ids, reciterId) {
  const [map, setMap] = useState({})
  const key = ids.join(',') + '|' + reciterId
  useEffect(() => {
    let live = true
    setMap({})
    ids.forEach((id) => fetchDuration(reciterId, id).then((d) => live && setMap((m) => ({ ...m, [id]: d })), () => {}))
    return () => { live = false }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])
  return map
}

export default function PlaylistPanel() {
  const { chapters } = useChapters()
  const pl = usePlaylist()
  const act = usePlaylistActions()
  const { settings } = useSettings()
  const { plMode, ui, playPlaylist, toggle } = usePlayer()
  const toast = useToast()
  const [drag, setDrag] = useState({ from: null, over: null })
  const [confirmClear, setConfirmClear] = useState(false)
  const durations = useDurations(pl.items, settings.reciterId)
  const total = pl.items.length ? totalDuration(pl.items, durations) : null
  const nameOf = (id) => chapters.find((c) => c.id === id)
  useEffect(() => { if (!confirmClear) return; const t = setTimeout(() => setConfirmClear(false), 4000); return () => clearTimeout(t) }, [confirmClear])

  if (!pl.items.length) {
    return (
      <div className="pl-empty">
        <ListMusic width={36} height={36} />
        <h2>Senarai Main anda kosong</h2>
        <p className="muted">Ketik ikon hati pada mana-mana surah untuk menambahnya, atau mulakan dengan set cadangan.</p>
        {!pl.starterDismissed && (
          <div className="pl-starter">
            <p className="eyebrow">Set cadangan</p>
            <ul>{STARTER.map((id) => <li key={id}><StarBadge n={id} small />{nameOf(id)?.name}</li>)}</ul>
            <div className="pl-starter-actions">
              <button className="btn primary" onClick={() => { act.add(STARTER); toast('Set cadangan ditambah') }}>Tambah set cadangan</button>
              <button className="btn" onClick={act.dismissStarter}>Tidak, terima kasih</button>
            </div>
          </div>
        )}
        <Link className="btn" to="/">Pilih surah</Link>
      </div>
    )
  }

  const drop = (to) => { if (drag.from != null && to != null) act.move(drag.from, to); setDrag({ from: null, over: null }) }
  return (
    <div className="pl">
      <div className="pl-bar">
        <button className="btn primary" onClick={() => playPlaylist()}><Play width={18} height={18} /> Main semua</button>
        <button className={'chip-btn' + (pl.shuffle ? ' on' : '')} aria-pressed={pl.shuffle} onClick={() => act.setShuffle(!pl.shuffle)}><Shuffle width={16} height={16} /> Rawak</button>
        <button className={'chip-btn' + (pl.repeat ? ' on' : '')} aria-pressed={pl.repeat} onClick={() => act.setRepeat(!pl.repeat)}><Repeat width={16} height={16} /> Ulang senarai</button>
        {confirmClear
          ? <button className="btn danger sm" onClick={() => { act.clear(); setConfirmClear(false) }}>Pasti? Kosongkan</button>
          : <button className="btn sm" onClick={() => setConfirmClear(true)}><Trash width={16} height={16} /> Kosongkan</button>}
      </div>
      <p className="pl-summary muted">
        {pl.items.length} surah{total != null && <> · jumlah {formatDuration(total)}</>} · seret <Grip width={14} height={14} className="inline-icon" /> atau guna anak panah untuk susun semula
      </p>
      <ol className="pl-list" aria-label="Senarai Main">
        {pl.items.map((id, i) => {
          const c = nameOf(id)
          const current = plMode && ui.chapter === id
          return (
            <li key={id} data-id={id} draggable
              className={'pl-row' + (current ? ' current' : '') + (drag.from === i ? ' dragging' : '') + (drag.over === i && drag.from !== i ? ' over' : '')}
              onDragStart={(e) => { setDrag({ from: i, over: i }); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', String(id)) }}
              onDragOver={(e) => { e.preventDefault(); if (drag.over !== i) setDrag((d) => ({ ...d, over: i })) }}
              onDrop={(e) => { e.preventDefault(); drop(i) }}
              onDragEnd={() => setDrag({ from: null, over: null })}>
              <span className="pl-grip" aria-hidden="true"><Grip /></span>
              <StarBadge n={id} small />
              <Link to={`/surah/${id}`} className="pl-name">
                <strong>{c?.name}</strong>
                <span className="muted small">{c?.ms} · {c?.n} ayat{Number.isFinite(durations[id]) && <> · {formatDuration(durations[id])}</>}</span>
              </Link>
              <span className="pl-ar" lang="ar" dir="rtl">{c?.ar}</span>
              <span className="pl-actions">
                <button className="act" onClick={() => (current ? toggle() : playPlaylist(id))} aria-label={`Main ${c?.name}`}><Play /></button>
                <button className="act" disabled={i === 0} onClick={() => act.move(i, i - 1)} aria-label={`Naikkan ${c?.name}`}><ArrowUp /></button>
                <button className="act" disabled={i === pl.items.length - 1} onClick={() => act.move(i, i + 1)} aria-label={`Turunkan ${c?.name}`}><ArrowDown /></button>
                <button className="act" onClick={() => act.remove(id)} aria-label={`Buang ${c?.name} dari senarai`}><Trash /></button>
              </span>
            </li>
          )
        })}
      </ol>
    </div>
  )
}
