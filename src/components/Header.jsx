import { useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { useAuth } from '../hooks/useAuth.jsx'
import { useSettings } from '../hooks/useSettings.jsx'
import GoogleSignIn from './GoogleSignIn.jsx'
import { Compass, LogOut, Settings } from './Icons.jsx'
import JumpDialog from './JumpDialog.jsx'
import Logo from './Logo.jsx'

const SYNC_LABEL = { syncing: 'Menyegerak kemajuan…', synced: 'Kemajuan disegerakkan', error: 'Tidak dapat menyegerak buat masa ini. Kemajuan disimpan pada peranti ini' }

function Avatar({ user }) {
  const [broken, setBroken] = useState(false)
  if (!user.picture || broken) return <span className="avatar" aria-hidden="true">{(user.name || user.email || '?').trim().charAt(0).toUpperCase()}</span>
  return <img className="avatar" src={user.picture} alt="" width="28" height="28" referrerPolicy="no-referrer" onError={() => setBroken(true)} />
}

/** Guest: Google button (or the "akan datang" placeholder when the server offers no login). Signed in: avatar + Log keluar. */
function Account() {
  const { googleClientId, user, syncStatus, signOut } = useAuth()
  if (user) {
    const hint = SYNC_LABEL[syncStatus]
    return (
      <div className="user-chip" role="group" aria-label={`Log masuk sebagai ${user.name || user.email}`}>
        <Avatar user={user} />
        <span className="u-name">{user.name || user.email}</span>
        {hint && <span className={`sync-dot ${syncStatus}`} role="img" aria-label={hint} title={hint} />}
        <button className="btn sm" onClick={signOut} aria-label="Log keluar" title="Log keluar">
          <span className="u-out">Log keluar</span>
          <span className="u-glyph" aria-hidden="true"><LogOut width="18" height="18" /></span>
        </button>
      </div>
    )
  }
  if (googleClientId) return <GoogleSignIn />
  return (
    <button className="btn google sm" disabled aria-disabled="true" aria-label="Log masuk dengan Google (akan datang)" title="Log masuk dengan Google (akan datang)">
      <span className="g-full" aria-hidden="true">Log masuk dengan Google (akan datang)</span>
      <span className="g-short" aria-hidden="true">Google · akan datang</span>
      <span className="g-glyph" aria-hidden="true">G</span>
    </button>
  )
}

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
          <Account />
          <button className="icon-btn" onClick={() => setJump(true)} aria-label="Pergi ke ayat atau muka surat"><Compass /></button>
          <button className="icon-btn" onClick={() => setDrawerOpen(true)} aria-label="Buka tetapan"><Settings /></button>
        </div>
      </div>
      <JumpDialog open={jump} onClose={() => setJump(false)} />
    </header>
  )
}
