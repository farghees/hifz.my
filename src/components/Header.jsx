import { useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { useSettings } from '../hooks/useSettings.jsx'
import { Compass, Settings } from './Icons.jsx'
import JumpDialog from './JumpDialog.jsx'
import Logo from './Logo.jsx'

export default function Header() {
  const { setDrawerOpen } = useSettings()
  const [jump, setJump] = useState(false)
  const { pathname, search } = useLocation()
  const onHome = pathname === '/'
  const tabParam = onHome ? new URLSearchParams(search).get('tab') : null
  const juzTab = tabParam === 'juz'
  const surahTab = onHome && (!tabParam || tabParam === 'surah')
  return (
    <header className="site-header">
      <div className="header-in">
        <Link to="/" className="brand" aria-label="Mushaf Hifz, laman utama">
          <Logo />
          <span className="brand-text">
            <strong>Mushaf Hifz</strong>
            <small>Al-Quran · hifz.my</small>
          </span>
        </Link>
        <nav className="header-nav" aria-label="Utama">
          <Link to="/" className={surahTab ? 'active' : ''} aria-current={surahTab ? 'page' : undefined}>Surah</Link>
          <Link to="/?tab=juz" className={juzTab ? 'active' : ''} aria-current={juzTab ? 'page' : undefined}>Juz</Link>
          <Link to="/playlist" className={pathname === '/playlist' ? 'active' : ''} aria-current={pathname === '/playlist' ? 'page' : undefined}>Senarai</Link>
        </nav>
        <div className="header-actions">
          <button className="btn google sm" disabled aria-disabled="true" aria-label="Log masuk dengan Google (akan datang)" title="Log masuk dengan Google (akan datang)">
            <span className="g-full" aria-hidden="true">Log masuk dengan Google (akan datang)</span>
            <span className="g-short" aria-hidden="true">Google · akan datang</span>
            <span className="g-glyph" aria-hidden="true">G</span>
          </button>
          <button className="icon-btn" onClick={() => setJump(true)} aria-label="Pergi ke ayat atau muka surat"><Compass /></button>
          <button className="icon-btn" onClick={() => setDrawerOpen(true)} aria-label="Buka tetapan"><Settings /></button>
        </div>
      </div>
      <JumpDialog open={jump} onClose={() => setJump(false)} />
    </header>
  )
}
