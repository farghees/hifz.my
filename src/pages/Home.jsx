import { useMemo } from 'react'
import { useSearchParams } from 'react-router-dom'
import Bi from '../components/Bi.jsx'
import BookmarkList from '../components/home/BookmarkList.jsx'
import ContinueCard from '../components/home/ContinueCard.jsx'
import JuzList from '../components/home/JuzList.jsx'
import PlaylistPanel from '../components/playlist/PlaylistPanel.jsx'
import SurahList from '../components/home/SurahList.jsx'
import { Search } from '../components/Icons.jsx'
import { useJuzIndex, useChapters } from '../hooks/useData.jsx'
import { useSettings } from '../hooks/useSettings.jsx'
import { useTitle } from '../hooks/useTitle.js'
import { pickText } from '../lib/arabicText.js'
import { describeRanges } from '../lib/indexes.js'
import { BISMILLAH } from '../lib/sampleText.js'
import { normalizeSearch } from '../lib/text.js'

const TABS = [
  { id: 'surah', ms: 'Surah', en: '114' },
  { id: 'juz', ms: 'Juz', en: '30' },
  { id: 'playlist', ms: 'Senarai Main', en: 'Playlist' },
  { id: 'bookmarks', ms: 'Penanda', en: 'Bookmarks' },
]

export default function Home() {
  useTitle('Baca, dengar & hafal')
  const { settings } = useSettings()
  const { chapters } = useChapters()
  const [params, setParams] = useSearchParams()
  const tab = TABS.some((t) => t.id === params.get('tab')) ? params.get('tab') : 'surah'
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
    const next = TABS[(TABS.findIndex((t) => t.id === tab) + step + TABS.length) % TABS.length].id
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
          <p className="eyebrow">Mushaf Hifz · Al-Quran penuh</p>
          <h1 id="hero-title">Baca, dengar &amp; hafal <em>Al-Quran</em></h1>
          <p className="lead">114 surah dengan terjemahan Melayu &amp; English, empat belas qari, dan ulangan ayat untuk menghafal.</p>
          <p className="hero-ar" lang="ar" dir="rtl" aria-hidden="true">{pickText(BISMILLAH, settings.arabicFont)}</p>
          <div className="pucuk" aria-hidden="true" />
        </div>
        <ContinueCard />
      </section>

      <section className="browse" aria-label="Senarai bacaan">
        <div className="browse-bar">
          <div className="tabs" role="tablist" aria-label="Pilih senarai" onKeyDown={onTabKey}>
            {TABS.map((t) => (
              <button key={t.id} role="tab" aria-selected={tab === t.id} tabIndex={tab === t.id ? 0 : -1} id={`tab-${t.id}`} aria-controls="browse-panel"
                className={tab === t.id ? 'on' : ''} onClick={() => update({ tab: t.id === 'surah' ? '' : t.id })}>
                <Bi ms={t.ms} en={t.en} />
              </button>
            ))}
          </div>
          {(tab === 'surah' || tab === 'juz') && (
            <label className="search">
              <Search />
              <span className="visually-hidden">Cari surah atau juz</span>
              <input type="search" value={q} placeholder="Cari surah, makna atau nombor…" onChange={(e) => update({ q: e.target.value })} />
            </label>
          )}
        </div>
        <div id="browse-panel" role="tabpanel" aria-labelledby={`tab-${tab}`}>
          {tab === 'surah' && <SurahList chapters={filtered} />}
          {tab === 'juz' && (juz.status === 'ok'
            ? <JuzList juzIndex={juz.data} chapters={chapters} juzNumbers={juzNumbers} />
            : juz.status === 'error' ? <p className="empty">Indeks juz tidak dapat dimuatkan. <button className="btn sm" onClick={juz.reload}>Cuba lagi</button></p> : <p className="empty">Memuatkan…</p>)}
          {tab === 'playlist' && <PlaylistPanel />}
          {tab === 'bookmarks' && <BookmarkList />}
        </div>
      </section>
    </>
  )
}
