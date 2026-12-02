import { useEffect, useState } from 'react'
import { useProgressActions } from '../../hooks/useProgress.js'
import { usePlaylistActions } from '../../hooks/usePlaylist.js'
import { useT } from '../../i18n/I18nContext.jsx'
import { formatAyahRange, validateExcerpt } from '../../lib/excerpt.js'
import Modal from '../Modal.jsx'
import { useToast } from '../Toast.jsx'

const digits = (v) => v.replace(/\D/g, '').slice(0, 3)

/**
 * "Save excerpt": pick an ayah range of one surah and save it to the playlist and/or as a bookmark.
 * `target` = { ch, n } (the chapter and the ayah whose menu opened it) or null when closed.
 */
const ERROR_KEY = { number: 'excerpt.errNumber', bounds: 'excerpt.errBounds', order: 'excerpt.errOrder' }

export default function ExcerptDialog({ target, onClose }) {
  const t = useT()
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
    const key = kind === 'playlist' ? (added ? 'excerpt.addedPlaylist' : 'excerpt.dupPlaylist') : (added ? 'excerpt.addedBookmark' : 'excerpt.dupBookmark')
    toast(t(key, { name: label }))
    onClose()
  }
  return (
    <Modal open onClose={onClose} title={t('excerpt.title')}>
      <form className="excerpt-form" onSubmit={(e) => { e.preventDefault(); save('playlist') }} noValidate>
        <p className="excerpt-surah"><strong>{ch.name}</strong> <span className="muted">· {t('surah.verses', { n: ch.n })}</span></p>
        <div className="excerpt-fields">
          <label htmlFor="ex-from">{t('excerpt.from')}
            <input id="ex-from" className="input" inputMode="numeric" autoComplete="off" value={from} aria-invalid={touched && !v.ok} onChange={(e) => setFrom(digits(e.target.value))} />
          </label>
          <span aria-hidden="true" className="excerpt-dash">–</span>
          <label htmlFor="ex-to">{t('excerpt.to')}
            <input id="ex-to" className="input" inputMode="numeric" autoComplete="off" value={to} aria-invalid={touched && !v.ok} onChange={(e) => setTo(digits(e.target.value))} />
          </label>
        </div>
        {!v.ok && (touched || from !== '' || to !== '') && <p className="form-error" role="alert">{t(ERROR_KEY[v.error], { max: v.max })}</p>}
        <div className="excerpt-actions">
          <button type="button" className="btn primary" disabled={!v.ok} onClick={() => save('playlist')}>{t('excerpt.addPlaylist')}</button>
          <button type="button" className="btn" disabled={!v.ok} onClick={() => save('bookmark')}>{t('excerpt.bookmark')}</button>
        </div>
      </form>
    </Modal>
  )
}
