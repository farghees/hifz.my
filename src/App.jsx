import { useEffect, useRef } from 'react'
import { BrowserRouter, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import Footer from './components/Footer.jsx'
import Header from './components/Header.jsx'
import PlayerBar from './components/PlayerBar.jsx'
import SettingsDrawer from './components/SettingsDrawer.jsx'
import { ToastProvider } from './components/Toast.jsx'
import { ayahParam } from './lib/excerpt.js'
import { AuthProvider } from './hooks/useAuth.jsx'
import { ChaptersProvider, useChapters } from './hooks/useData.jsx'
import { PlayerProvider } from './hooks/usePlayer.jsx'
import { SettingsProvider, useSettings } from './hooks/useSettings.jsx'
import { I18nProvider, useT } from './i18n/I18nContext.jsx'
import { useShortcuts } from './hooks/useShortcuts.js'
import { useWakeLock } from './hooks/useWakeLock.js'
import ContributorPage from './pages/ContributorPage.jsx'
import Home from './pages/Home.jsx'
import JuzPage from './pages/JuzPage.jsx'
import MushafPage from './pages/MushafPage.jsx'
import NotFound from './pages/NotFound.jsx'
import PlaylistPage from './pages/PlaylistPage.jsx'
import SurahPage from './pages/SurahPage.jsx'

// BASE_URL is "/" (or "/sub/"); react-router wants "/sub" without the trailing slash.
const basename = import.meta.env.BASE_URL.replace(/\/+$/, '') || '/'

function ScrollTop() {
  const { pathname } = useLocation()
  useEffect(() => { if (!/^\/(surah|juz|page)\//.test(pathname)) window.scrollTo(0, 0) }, [pathname])
  return null
}

function Shell() {
  const t = useT()
  useShortcuts()
  useWakeLock()
  const { chapters, status, reload } = useChapters()
  return (
    <>
      <a className="skip-link" href="#main">{t('app.skip')}</a>
      <Header />
      <main id="main" className="site-main" tabIndex={-1}>
        {status === 'ok' ? (
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/surah/:id" element={<SurahPage />} />
            <Route path="/surah/:id/:ayah" element={<SurahPage />} />
            <Route path="/juz/:n" element={<JuzPage />} />
            <Route path="/page/:n" element={<MushafPage />} />
            <Route path="/playlist" element={<PlaylistPage />} />
            <Route path="/contributor" element={<ContributorPage />} />
            <Route path="*" element={<NotFound />} />
          </Routes>
        ) : status === 'error' ? (
          <div className="notice" role="alert"><p>{t('app.dataError')}</p><button className="btn" onClick={reload}>{t('common.retry')}</button></div>
        ) : (
          <div className="skeleton" aria-busy="true"><i /><i /><i /></div>
        )}
      </main>
      <Footer />
      {chapters.length > 0 && <PlayerBar />}
      <SettingsDrawer />
    </>
  )
}

/** Auto-advance moves the page along with the audio when the user is reading the finished surah. */
function PlayerRoot({ children }) {
  const navigate = useNavigate()
  const loc = useLocation()
  const { settings } = useSettings()
  const ref = useRef({})
  ref.current = { pathname: loc.pathname, follow: settings.follow, navigate }
  const onAutoAdvance = (from, to, item) => {
    const { pathname, follow, navigate: nav } = ref.current
    if (follow && new RegExp(`^/surah/${from}(/|$)`).test(pathname)) nav(item?.kind === 'range' ? `/surah/${to}/${ayahParam(item.from, item.to)}` : `/surah/${to}`)
  }
  return <PlayerProvider onAutoAdvance={onAutoAdvance}>{children}</PlayerProvider>
}

/** The interface language lives in the settings (persisted); this feeds it to the i18n context. */
function SettingsLang({ children }) {
  const { settings } = useSettings()
  return <I18nProvider lang={settings.lang}>{children}</I18nProvider>
}

export default function App() {
  return (
    <BrowserRouter basename={basename}>
      <SettingsProvider>
        <SettingsLang>
          <ToastProvider>
            <AuthProvider>
              <ChaptersProvider>
                <PlayerRoot>
                  <ScrollTop />
                  <Shell />
                </PlayerRoot>
              </ChaptersProvider>
            </AuthProvider>
          </ToastProvider>
        </SettingsLang>
      </SettingsProvider>
    </BrowserRouter>
  )
}
