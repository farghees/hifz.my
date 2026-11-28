import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useChapters } from '../hooks/useData.jsx'
import { clampInt, parseAyahRef, TOTAL_JUZ, TOTAL_PAGES } from '../lib/indexes.js'
import Bi from './Bi.jsx'
import Modal from './Modal.jsx'

export default function JumpDialog({ open, onClose }) {
  const { chapters } = useChapters()
  const navigate = useNavigate()
  const [ref, setRef] = useState('')
  const [page, setPage] = useState('')
  const [error, setError] = useState('')

  const go = (to) => { setError(''); onClose(); navigate(to) }
  const submitAyah = (e) => {
    e.preventDefault()
    const p = parseAyahRef(ref, chapters)
    if (!p) return setError('Rujukan tidak sah. Contoh: 2:255 atau 36')
    go(p.ayah ? `/surah/${p.surah}/${p.ayah}` : `/surah/${p.surah}`)
  }
  const submitPage = (e) => {
    e.preventDefault()
    if (!page) return setError('Masukkan nombor muka surat (1–604).')
    go(`/page/${clampInt(page, 1, TOTAL_PAGES)}`)
  }

  return (
    <Modal open={open} onClose={onClose} title="Pergi ke · Jump to">
      <form onSubmit={submitAyah} className="jump-form">
        <label htmlFor="jump-ref"><Bi ms="Surah:Ayat" en="e.g. 2:255" /></label>
        <div className="row">
          <input id="jump-ref" className="input" inputMode="text" autoComplete="off" placeholder="2:255" value={ref} onChange={(e) => setRef(e.target.value)} />
          <button className="btn primary" type="submit">Pergi</button>
        </div>
      </form>

      <form onSubmit={submitPage} className="jump-form">
        <label htmlFor="jump-page"><Bi ms="Muka surat (1–604)" en="Mushaf page" /></label>
        <div className="row">
          <input id="jump-page" className="input" inputMode="numeric" autoComplete="off" placeholder="604" value={page} onChange={(e) => setPage(e.target.value.replace(/\D/g, ''))} />
          <button className="btn primary" type="submit">Pergi</button>
        </div>
      </form>

      <div className="jump-form">
        <label htmlFor="jump-juz"><Bi ms="Juz" en="Juz (1–30)" /></label>
        <select id="jump-juz" className="select" defaultValue="" onChange={(e) => e.target.value && go(`/juz/${e.target.value}`)}>
          <option value="" disabled>Pilih juz</option>
          {Array.from({ length: TOTAL_JUZ }, (_, i) => <option key={i} value={i + 1}>Juz {i + 1}</option>)}
        </select>
      </div>

      <div className="jump-form">
        <label htmlFor="jump-surah"><Bi ms="Surah" en="Surah" /></label>
        <select id="jump-surah" className="select" defaultValue="" onChange={(e) => e.target.value && go(`/surah/${e.target.value}`)}>
          <option value="" disabled>Pilih surah</option>
          {chapters.map((c) => <option key={c.id} value={c.id}>{c.id}. {c.name}</option>)}
        </select>
      </div>
      {error && <p className="form-error" role="alert">{error}</p>}
    </Modal>
  )
}
