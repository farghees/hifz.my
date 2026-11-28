import { useEffect, useState } from 'react'
import { useProgressActions } from '../../hooks/useProgress.js'
import { usePlaylistActions } from '../../hooks/usePlaylist.js'
import { formatAyahRange, validateExcerpt } from '../../lib/excerpt.js'
import Modal from '../Modal.jsx'
import { useToast } from '../Toast.jsx'

const digits = (v) => v.replace(/\D/g, '').slice(0, 3)

/**
 * "Simpan petikan": pick an ayah range of one surah and save it to the playlist and/or as a bookmark.
 * `target` = { ch, n } (the chapter and the ayah whose menu opened it) or null when closed.
 */
export default function ExcerptDialog({ target, onClose }) {
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [touched, setTouched] = useState(false)
  const plAct = usePlaylistActions()
  const { bookmarkRange } = useProgressActions()
  const toast = useToast()
  const key = target ? `${target.ch.id}:${target.n}` : null
  useEffect(() => { if (target) { setFrom(String(target.n)); setTo(String(target.n)); setTouched(false) } }, [key]) // eslint-disable-line react-hooks/exhaustive-deps
  if (!target) return null
  const { ch } = target
  const v = validateExcerpt(from, to, ch.n)
  const label = `${ch.name} ${v.ok ? formatAyahRange(v.from, v.to) : ''}`.trim()
  const save = (kind) => {
    setTouched(true)
    if (!v.ok) return
    const added = kind === 'playlist' ? plAct.addRange(ch.id, v.from, v.to) : bookmarkRange(ch.id, v.from, v.to)
    const where = kind === 'playlist' ? 'Senarai Main' : 'penanda'
    toast(added ? `${label} ditambah ke ${where}` : `${label} sudah ada dalam ${where}`)
    onClose()
  }
  return (
    <Modal open onClose={onClose} title="Simpan petikan">
      <form className="excerpt-form" onSubmit={(e) => { e.preventDefault(); save('playlist') }} noValidate>
        <p className="excerpt-surah"><strong>{ch.name}</strong> <span className="muted">· {ch.n} ayat</span></p>
        <div className="excerpt-fields">
          <label htmlFor="ex-from">Dari ayat
            <input id="ex-from" className="input" inputMode="numeric" autoComplete="off" value={from} aria-invalid={touched && !v.ok} onChange={(e) => setFrom(digits(e.target.value))} />
          </label>
          <span aria-hidden="true" className="excerpt-dash">–</span>
          <label htmlFor="ex-to">Hingga ayat
            <input id="ex-to" className="input" inputMode="numeric" autoComplete="off" value={to} aria-invalid={touched && !v.ok} onChange={(e) => setTo(digits(e.target.value))} />
          </label>
        </div>
        {!v.ok && (touched || from !== '' || to !== '') && <p className="form-error" role="alert">{v.error}</p>}
        <div className="excerpt-actions">
          <button type="button" className="btn primary" disabled={!v.ok} onClick={() => save('playlist')}>Tambah ke Senarai Main</button>
          <button type="button" className="btn" disabled={!v.ok} onClick={() => save('bookmark')}>Tandabuku</button>
        </div>
      </form>
    </Modal>
  )
}
