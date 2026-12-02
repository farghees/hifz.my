import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useChapters } from '../hooks/useData.jsx'
import { clampInt, parseAyahRef, TOTAL_JUZ, TOTAL_PAGES } from '../lib/indexes.js'
import { useT } from '../i18n/I18nContext.jsx'
import Modal from './Modal.jsx'

export default function JumpDialog({ open, onClose }) {
  const t = useT()
  const { chapters } = useChapters()
  const navigate = useNavigate()
  const [ref, setRef] = useState('')
  const [page, setPage] = useState('')
  const [error, setError] = useState('')

  const go = (to) => { setError(''); onClose(); navigate(to) }
  const submitAyah = (e) => {
    e.preventDefault()
    const p = parseAyahRef(ref, chapters)
    if (!p) return setError(t('jump.errRef'))
    go(p.ayah ? `/surah/${p.surah}/${p.ayah}` : `/surah/${p.surah}`)
  }
  const submitPage = (e) => {
    e.preventDefault()
    if (!page) return setError(t('jump.errPage'))
    go(`/page/${clampInt(page, 1, TOTAL_PAGES)}`)
  }

  return (
    <Modal open={open} onClose={onClose} title={t('jump.title')}>
      <form onSubmit={submitAyah} className="jump-form">
        <label htmlFor="jump-ref">{t('jump.ref')} <small className="muted">({t('jump.refHint')})</small></label>
        <div className="row">
          <input id="jump-ref" className="input" inputMode="text" autoComplete="off" placeholder="2:255" value={ref} onChange={(e) => setRef(e.target.value)} />
          <button className="btn primary" type="submit">{t('jump.go')}</button>
        </div>
      </form>

      <form onSubmit={submitPage} className="jump-form">
        <label htmlFor="jump-page">{t('jump.page')}</label>
        <div className="row">
          <input id="jump-page" className="input" inputMode="numeric" autoComplete="off" placeholder="604" value={page} onChange={(e) => setPage(e.target.value.replace(/\D/g, ''))} />
          <button className="btn primary" type="submit">{t('jump.go')}</button>
        </div>
      </form>

      <div className="jump-form">
        <label htmlFor="jump-juz">{t('jump.juz')} (1–30)</label>
        <select id="jump-juz" className="select" defaultValue="" onChange={(e) => e.target.value && go(`/juz/${e.target.value}`)}>
          <option value="" disabled>{t('jump.pickJuz')}</option>
          {Array.from({ length: TOTAL_JUZ }, (_, i) => <option key={i} value={i + 1}>{t('jump.juzOption', { n: i + 1 })}</option>)}
        </select>
      </div>

      <div className="jump-form">
        <label htmlFor="jump-surah">{t('jump.surah')}</label>
        <select id="jump-surah" className="select" defaultValue="" onChange={(e) => e.target.value && go(`/surah/${e.target.value}`)}>
          <option value="" disabled>{t('jump.pickSurah')}</option>
          {chapters.map((c) => <option key={c.id} value={c.id}>{c.id}. {c.name}</option>)}
        </select>
      </div>
      {error && <p className="form-error" role="alert">{error}</p>}
    </Modal>
  )
}
