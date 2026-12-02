import { useMemo } from 'react'
import { useSearchParams } from 'react-router-dom'
import BookmarkList from '../components/home/BookmarkList.jsx'
import ContinueCard from '../components/home/ContinueCard.jsx'
import JuzList from '../components/home/JuzList.jsx'
import PlaylistPanel from '../components/playlist/PlaylistPanel.jsx'
import SurahList from '../components/home/SurahList.jsx'
import { Search } from '../components/Icons.jsx'
import { useJuzIndex, useChapters } from '../hooks/useData.jsx'
import { useSettings } from '../hooks/useSettings.jsx'
import { useT } from '../i18n/I18nContext.jsx'
import { useTitle } from '../hooks/useTitle.js'
import { pickText } from '../lib/arabicText.js'
import { describeRanges } from '../lib/indexes.js'
import { BISMILLAH } from '../lib/sampleText.js'
import { normalizeSearch } from '../lib/text.js'

const TABS = [
  { id: 'surah', label: 'tab.surah' },
  { id: 'juz', label: 'tab.juz' },
  { id: 'playlist', label: 'tab.playlist' },
  { id: 'bookmarks', label: 'tab.bookmarks' },
]

export default function Home() {
  const t = useT()
  useTitle(t('title.home'))
  const { settings } = useSettings()
  const { chapters } = useChapters()
  const [params, setParams] = useSearchParams()
  const tab = TABS.some((x) => x.id === params.get('tab')) ? params.get('tab') : 'surah'
  const q = params.get('q') ?? ''
  const juz = useJuzIndex()

  const update = (patch) => {
    // start from the live URL, not a render snapshot (router state can lag a frame behind history)
    const next = new URLSearchParams(window.location.search)
    for (const [k, v] of Object.entries(patch)) v ? next.set(k, v) : next.delete(k)
    setParams(next, { replace: true })
  }

  const onTabKey = (e) => {
    const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0
    if (!step) return
    e.preventDefault()
    const next = TABS[(TABS.findIndex((x) => x.id === tab) + step + TABS.length) % TABS.length].id
    update({ tab: next === 'surah' ? '' : next })
    requestAnimationFrame(() => document.getElementById(`tab-${next}`)?.focus())
  }

  const needle = normalizeSearch(q)
  const filtered = useMemo(() => {
    if (!needle) return chapters
    return chapters.filter((c) => String(c.id) === needle || normalizeSearch(`${c.name} ${c.ms} ${c.en}`).includes(needle) || c.ar.includes(q.trim()))
  }, [chapters, needle, q])

  const juzNumbers = useMemo(() => {
    const all = Array.from({ length: 30 }, (_, i) => i + 1)
    if (!needle || !juz.data) return all
    return all.filter((n) => String(n) === needle || normalizeSearch(describeRanges(juz.data[String(n)] ?? [], chapters)).includes(needle))
  }, [needle, juz.data, chapters])

  return (
    <>
      <section className="hero" aria-labelledby="hero-title">
        <div className="hero-panel">
          <p className="eyebrow">{t('home.eyebrow')}</p>
          <h1 id="hero-title">{t('home.heroA')} <em>{t('home.heroB')}</em></h1>
          <p className="lead">{t('home.lead')}</p>
          <p className="hero-ar" lang="ar" dir="rtl" aria-hidden="true">{pickText(BISMILLAH, settings.arabicFont)}</p>
          <div className="pucuk" aria-hidden="true" />
        </div>
        <ContinueCard />
      </section>

      <section className="browse" aria-label={t('home.browse')}>
        <div className="browse-bar">
          <div className="tabs" role="tablist" aria-label={t('home.tabs')} onKeyDown={onTabKey}>
            {TABS.map((tab_) => (
              <button key={tab_.id} role="tab" aria-selected={tab === tab_.id} tabIndex={tab === tab_.id ? 0 : -1} id={`tab-${tab_.id}`} aria-controls="browse-panel"
                className={tab === tab_.id ? 'on' : ''} onClick={() => update({ tab: tab_.id === 'surah' ? '' : tab_.id })}>
                {t(tab_.label)}
              </button>
            ))}
          </div>
          {(tab === 'surah' || tab === 'juz') && (
            <label className="search">
              <Search />
              <span className="visually-hidden">{t('home.searchLabel')}</span>
              <input type="search" value={q} placeholder={t('home.searchPlaceholder')} onChange={(e) => update({ q: e.target.value })} />
            </label>
          )}
        </div>
        <div id="browse-panel" role="tabpanel" aria-labelledby={`tab-${tab}`}>
          {tab === 'surah' && <SurahList chapters={filtered} />}
          {tab === 'juz' && (juz.status === 'ok'
            ? <JuzList juzIndex={juz.data} chapters={chapters} juzNumbers={juzNumbers} />
            : juz.status === 'error' ? <p className="empty">{t('home.juzError')} <button className="btn sm" onClick={juz.reload}>{t('common.retry')}</button></p> : <p className="empty">{t('common.loading')}</p>)}
          {tab === 'playlist' && <PlaylistPanel />}
          {tab === 'bookmarks' && <BookmarkList />}
        </div>
      </section>
    </>
  )
}
