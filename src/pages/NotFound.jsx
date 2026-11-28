import { Link } from 'react-router-dom'
import { useTitle } from '../hooks/useTitle.js'

export default function NotFound({ what = 'Halaman' }) {
  useTitle('Tidak ditemui')
  return (
    <section className="notfound">
      <p className="eyebrow">404</p>
      <h1>{what} tidak ditemui</h1>
      <p className="muted">Pautan ini tidak sepadan dengan mana-mana surah, juz atau muka surat. · Not found.</p>
      <Link className="btn primary" to="/">Kembali ke senarai surah</Link>
    </section>
  )
}
