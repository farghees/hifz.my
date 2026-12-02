import { useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { useAuth } from '../hooks/useAuth.jsx'
import { useSettings } from '../hooks/useSettings.jsx'
import { useT } from '../i18n/I18nContext.jsx'
import { LANGS, LANG_NAMES, normalizeLang } from '../i18n/translate.js'
import GoogleSignIn from './GoogleSignIn.jsx'
import { Compass, LogOut, Settings } from './Icons.jsx'
import JumpDialog from './JumpDialog.jsx'
import Logo from './Logo.jsx'

const SYNC_KEY = { syncing: 'sync.syncing', synced: 'sync.synced', error: 'sync.error' }

function Avatar({ user }) {
  const [broken, setBroken] = useState(false)
  if (!user.picture || broken) return <span className="avatar" aria-hidden="true">{(user.name || user.email || '?').trim().charAt(0).toUpperCase()}</span>
  return <img className="avatar" src={user.picture} alt="" width="28" height="28" referrerPolicy="no-referrer" onError={() => setBroken(true)} />
}

/** Guest: Google button (or the "coming soon" placeholder when the server offers no login). Signed in: avatar + sign out. */
function Account() {
  const t = useT()
  const { googleClientId, user, syncStatus, signOut } = useAuth()
  if (user) {
    const hint = SYNC_KEY[syncStatus] && t(SYNC_KEY[syncStatus])
    return (
      <div className="user-chip" role="group" aria-label={t('auth.signedInAs', { name: user.name || user.email })}>
        <Avatar user={user} />
        <span className="u-name">{user.name || user.email}</span>
        {hint && <span className={`sync-dot ${syncStatus}`} role="img" aria-label={hint} title={hint} />}
        <button className="btn sm" onClick={signOut} aria-label={t('auth.signOut')} title={t('auth.signOut')}>
          <span className="u-out">{t('auth.signOut')}</span>
          <span className="u-glyph" aria-hidden="true"><LogOut width="18" height="18" /></span>
        </button>
      </div>
    )
  }
  if (googleClientId) return <GoogleSignIn />
  return (
    <button className="btn google sm" disabled aria-disabled="true" aria-label={t('auth.signInSoon')} title={t('auth.signInSoon')}>
      <span className="g-full" aria-hidden="true">{t('auth.signInSoon')}</span>
      <span className="g-short" aria-hidden="true">{t('auth.signInSoonShort')}</span>
      <span className="g-glyph" aria-hidden="true">G</span>
    </button>
  )
}

/** Compact language switcher (EN / MS / ID); the full picker is in the settings drawer. */
function LangSelect({ crowded }) {
  const t = useT()
  const { settings, set } = useSettings()
  return (
    <select className={'select sm lang-select' + (crowded ? ' crowded' : '')} value={settings.lang} aria-label={t('header.language')} title={LANG_NAMES[settings.lang]}
      onChange={(e) => set({ lang: normalizeLang(e.target.value) })}>
      {LANGS.map((l) => <option key={l} value={l} title={LANG_NAMES[l]}>{l.toUpperCase()}</option>)}
    </select>
  )
}

export default function Header() {
  const t = useT()
  const { user } = useAuth()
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
        <Link to="/" className="brand" aria-label={t('header.home')}>
          <Logo />
          <span className="brand-text">
            <strong>Mushaf Hifz</strong>
            <small>Al-Quran · hifz.my</small>
          </span>
        </Link>
        <nav className="header-nav" aria-label={t('header.nav')}>
          <Link to="/" className={surahTab ? 'active' : ''} aria-current={surahTab ? 'page' : undefined}>{t('header.surah')}</Link>
          <Link to="/?tab=juz" className={juzTab ? 'active' : ''} aria-current={juzTab ? 'page' : undefined}>{t('header.juz')}</Link>
          <Link to="/playlist" className={pathname === '/playlist' ? 'active' : ''} aria-current={pathname === '/playlist' ? 'page' : undefined}>{t('header.playlist')}</Link>
        </nav>
        <div className="header-actions">
          <Account />
          <LangSelect crowded={Boolean(user)} />
          <button className="icon-btn" onClick={() => setJump(true)} aria-label={t('header.jump')}><Compass /></button>
          <button className="icon-btn" onClick={() => setDrawerOpen(true)} aria-label={t('header.settings')}><Settings /></button>
        </div>
      </div>
      <JumpDialog open={jump} onClose={() => setJump(false)} />
    </header>
  )
}
