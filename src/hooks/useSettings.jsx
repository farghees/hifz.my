import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { DEFAULT_ARABIC_FONT, normalizeArabicFont } from '../lib/arabicText.js'
import { DEFAULT_LANG, normalizeLang } from '../i18n/translate.js'
import { DEFAULT_REPEAT, normalizeRepeat, serializeRepeat } from '../lib/repeat.js'
import { readJson, writeJson } from '../lib/storage.js'

export const SETTINGS_KEY = 'hifz.full.settings.v1'
export const DEFAULT_QARI = 10 // Sa'ud ash-Shuraim (Murattal), qdc id
export const SPEEDS = [0.75, 1, 1.25]

export const DEFAULTS = {
  lang: DEFAULT_LANG, // interface language: 'en' (default, also for people who never chose) | 'ms' | 'id'
  arabicSize: 34, // px
  arabicFont: DEFAULT_ARABIC_FONT, // 'uthmani' (KFGQPC UthmanicHafs, as quran.com) | 'amiri' (Amiri Quran)
  showMs: true,
  showEn: true,
  view: 'verse', // 'verse' | 'mushaf'
  theme: 'dark', // 'dark' (navy + gold, default) | 'light' | 'system'
  reciterId: DEFAULT_QARI,
  speed: 1,
  repeat: DEFAULT_REPEAT,
  autoAdvance: false,
  follow: true,
  keepAwake: true, // Screen Wake Lock while playing / reading
  reciteBismillah: true, // recite the reciter's Bismillah before a surah (the QDC chapter files omit it)
  reciteTaawwudh: true, // recite the Ta'awwudh before a playlist excerpt (petikan) that starts after ayah 1
  tajweed: false, // "Tajwid berwarna": colour the tajweed rules in the Arabic text (off: the text looks as it always did)
  wordAudio: true, // "Ketik perkataan untuk dengar": tapping a word plays that word's clip (quran.com word-by-word audio)
}

function load() {
  const raw = readJson(SETTINGS_KEY, {})
  const s = { ...DEFAULTS, ...(raw && typeof raw === 'object' ? raw : {}) }
  s.lang = normalizeLang(s.lang)
  s.repeat = normalizeRepeat(s.repeat)
  s.arabicFont = normalizeArabicFont(s.arabicFont)
  s.reciteBismillah = s.reciteBismillah !== false
  s.reciteTaawwudh = s.reciteTaawwudh !== false
  s.tajweed = s.tajweed === true
  s.wordAudio = s.wordAudio !== false
  s.arabicSize = Math.min(64, Math.max(22, Number(s.arabicSize) || DEFAULTS.arabicSize))
  if (!SPEEDS.includes(s.speed)) s.speed = 1
  if (!['verse', 'mushaf'].includes(s.view)) s.view = 'verse'
  if (!['system', 'light', 'dark'].includes(s.theme)) s.theme = 'dark'
  return s
}

const Ctx = createContext(null)

export function SettingsProvider({ children }) {
  const [settings, setSettings] = useState(load)
  const [drawerOpen, setDrawerOpen] = useState(false)

  useEffect(() => { writeJson(SETTINGS_KEY, { ...settings, repeat: serializeRepeat(settings.repeat) }) }, [settings])

  // theme -> <html data-theme="light|dark">; "system" follows prefers-color-scheme live
  useEffect(() => {
    const mq = window.matchMedia?.('(prefers-color-scheme: dark)')
    const apply = () => {
      const t = settings.theme === 'system' ? (mq?.matches ? 'dark' : 'light') : settings.theme
      document.documentElement.dataset.theme = t
      document.querySelector('meta[name="theme-color"]')?.setAttribute('content', t === 'dark' ? '#0a1020' : '#f7f3e8')
    }
    apply()
    mq?.addEventListener?.('change', apply)
    return () => mq?.removeEventListener?.('change', apply)
  }, [settings.theme])

  // Arabic font -> <html data-arfont>; tokens.css maps it to --font-quran (the Quran text: verses, mushaf runs, Bismillah)
  useEffect(() => { document.documentElement.dataset.arfont = settings.arabicFont }, [settings.arabicFont])

  // Arabic size is a CSS variable so changing it never re-renders the verse list
  useEffect(() => { document.documentElement.style.setProperty('--ar-size', `${settings.arabicSize}px`) }, [settings.arabicSize])

  const set = useCallback((patch) => setSettings((s) => ({ ...s, ...(typeof patch === 'function' ? patch(s) : patch) })), [])
  const value = useMemo(() => ({ settings, set, drawerOpen, setDrawerOpen }), [settings, set, drawerOpen])
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export const useSettings = () => useContext(Ctx)
