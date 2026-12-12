import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useChapters, useBlocks } from '../../hooks/useData.jsx'
import { usePlayer } from '../../hooks/usePlayer.jsx'
import { useProgress, useProgressActions } from '../../hooks/useProgress.js'
import { sliceBlocks } from '../../lib/indexes.js'
import { useFollowScroll, useProgressiveCount, useReadTracking, useScrollToTarget } from '../../hooks/useReaderEffects.js'
import { useSettings } from '../../hooks/useSettings.jsx'
import { useT } from '../../i18n/I18nContext.jsx'
import { useTajweed } from '../../hooks/useTajweed.js'
import { useWordAudio } from '../../hooks/useWordAudio.js'
import { hasInRanges } from '../../lib/ranges.js'
import { tajweedTapped } from '../../lib/tajweed.js'
import { formatCopy } from '../../lib/text.js'
import { useToast } from '../Toast.jsx'
import Ayah from './Ayah.jsx'
import ExcerptDialog from './ExcerptDialog.jsx'
import MemorisePanel from './MemorisePanel.jsx'
import MushafFlow from './MushafFlow.jsx'
import ReaderPager from './ReaderPager.jsx'
import ReaderToolbar from './ReaderToolbar.jsx'
import TajweedLegend from './TajweedLegend.jsx'
import TajweedPopover from './TajweedPopover.jsx'
import SurahHeading, { Bismillah } from './SurahHeading.jsx'

// Build-time flag (default off: the chunk is not even built): card with the rules of the upcoming verse while it plays.
const TajweedPreview = import.meta.env.VITE_TAJWID_PREVIEW === '1' ? lazy(() => import('./TajweedPreview.jsx')) : null

/**
 * Generic reader for any list of ranges (a surah, a juz, a mushaf page).
 * kind: 'surah' | 'juz' | 'page'; target: { s, n, to } deep-link ayah (or range n..to) or null.
 */
export default function Reader({ kind, id, ranges, target, header, pager }) {
  const t = useT()
  const { settings } = useSettings()
  const { chapters } = useChapters()
  const { blocks, status, reload } = useBlocks(ranges, `${kind}:${id}`)
  const { ui, playAyah, repeatAyah, setStartPoint } = usePlayer()
  const progress = useProgress()
  const { bookmark, memorise } = useProgressActions()
  const toast = useToast()
  const listRef = useRef(null)
  const [excerpt, setExcerpt] = useState(null) // { ch, n } while the "Save excerpt" dialog is open
  const [tip, setTip] = useState(null) // { code, rect } while the tajweed-rule popover is open
  const settingsRef = useRef(settings)
  settingsRef.current = settings
  const ready = status === 'ok' && blocks.length > 0
  const verseMode = settings.view === 'verse'

  // idle "play" button on the player bar starts here
  const first = ranges?.[0]
  useEffect(() => {
    if (first) setStartPoint({ chapter: first.s, ayah: target?.s === first.s ? target.n : first.f })
    return () => setStartPoint(null)
  }, [first?.s, first?.f, target?.s, target?.n, setStartPoint]) // eslint-disable-line react-hooks/exhaustive-deps

  const total = useMemo(() => blocks.reduce((sum, b) => sum + b.verses.length, 0), [blocks])
  const count = useProgressiveCount(total, `${kind}:${id}:${settings.view}`, Boolean(target))
  const shown = useMemo(() => sliceBlocks(blocks, count), [blocks, count])

  useScrollToTarget(target, ready, `${kind}:${id}:${settings.view}`)
  useReadTracking(listRef, [ready, kind, id, settings.view, count])
  useFollowScroll(ui.chapter, ui.ayah, settings.follow && ui.playing)

  const tajweed = useTajweed(shown, settings.tajweed)
  const playWord = useWordAudio()
  const lastTajweedStatus = useRef('off')
  useEffect(() => {
    if (tajweed.status === 'error' && lastTajweedStatus.current !== 'error') toast(t('reader.tajweedError'))
    lastTajweedStatus.current = tajweed.status
  }, [tajweed.status, toast, t])

  const byKey = useMemo(() => {
    const m = new Map()
    for (const b of blocks) for (const v of b.verses) m.set(`${b.s}:${v.n}`, v)
    return m
  }, [blocks])

  const actions = useMemo(() => ({
    play: (s, n) => playAyah(s, n),
    repeat: (s, n) => { repeatAyah(s, n); toast(t('reader.repeating', { s, n })) },
    bookmark: (s, n) => bookmark(s, n),
    memorise: (s, n, on) => memorise(s, n, n, on),
    excerpt: (s, n) => { const ch = chapters.find((c) => c.id === s); if (ch) setExcerpt({ ch, n }) },
    copy: async (s, n) => {
      const v = byKey.get(`${s}:${n}`)
      const ch = chapters.find((c) => c.id === s)
      if (!v || !ch) return
      const st = settingsRef.current
      const text = formatCopy({ surahName: ch.name, ayah: { surah: s, n }, arabic: v.a, ms: st.showMs ? v.m : '', en: st.showEn ? v.e : '' })
      try { await navigator.clipboard.writeText(text); toast(t('reader.copied')) } catch { toast(t('reader.copyFailed')) }
    },
  }), [playAyah, repeatAyah, bookmark, memorise, byKey, chapters, toast, t])
  const closeExcerpt = useMemo(() => () => setExcerpt(null), [])
  const closeTip = useCallback(() => setTip(null), [])
  useEffect(() => { setTip(null) }, [settings.tajweed, settings.view, kind, id]) // the text it points at is gone

  // Tap-to-hear: ONE delegated click handler for the whole list (a word span carries data-w = its 1-based index; its ayah carries
  // data-s / data-n). Ignored while text is being selected, so copying Arabic still works.
  const onBodyClick = useCallback((e) => {
    // A tap on a tajweed-coloured letter also opens its rule popover; the tap-to-hear / play-ayah behaviour below is unchanged.
    if (settingsRef.current.tajweed && !window.getSelection?.()?.toString()) setTip(tajweedTapped(e.target))
    if (!settingsRef.current.wordAudio) return
    const word = e.target.closest?.('[data-w]')
    if (!word || window.getSelection?.()?.toString()) return
    const host = word.closest('[data-s][data-n]')
    if (!host) return
    const s = Number(host.dataset.s)
    const n = Number(host.dataset.n)
    const verse = byKey.get(`${s}:${n}`)
    if (verse) playWord(s, n, Number(word.dataset.w), verse.a)
  }, [byKey, playWord])

  const activeKey = ui.chapter && ui.ayah ? `${ui.chapter}:${ui.ayah}` : null
  const surah = kind === 'surah' ? chapters.find((c) => c.id === id) : null

  return (
    <div className="reader">
      {header}
      {surah && <SurahHeading ch={surah} />}
      {surah && ready && <MemorisePanel ch={surah} />}
      <ReaderToolbar surah={surah} />
      {settings.tajweed && <TajweedLegend />}

      {status === 'loading' && <div className="skeleton" aria-busy="true" aria-label={t('reader.loading')}><i /><i /><i /><i /></div>}
      {status === 'error' && (
        <div className="notice" role="alert">
          <p>{t('reader.error')}</p>
          <button className="btn" onClick={reload}>{t('common.retry')}</button>
        </div>
      )}

      {ready && (
        <div ref={listRef} onClick={onBodyClick} className={'reader-body ' + (verseMode ? 'is-verse' : 'is-mushaf') + (settings.wordAudio ? ' wt' : '') + (settings.tajweed ? ' tj-on' : '')}>
          {verseMode ? shown.map((b) => {
            const ch = chapters.find((c) => c.id === b.s)
            const memRanges = progress.surahs[b.s]?.memorised ?? []
            return (
              <section key={`${b.s}:${b.f}`} className="block">
                {b.f === 1 && ch && kind !== 'surah' && <SurahHeading ch={ch} compact />}
                {b.f === 1 && ch && ch.id !== 1 && ch.id !== 9 && <Bismillah active={ui.intro === 'bismillah' && ui.chapter === b.s} />}
                {b.f > 1 && kind !== 'surah' && ch && <p className="continues">{t('reader.continues', { name: ch.name, f: b.f })}</p>}
                <div className="ayat">
                  {b.verses.map((v) => (
                    <Ayah key={v.n} s={b.s} v={v} actions={actions} showMs={settings.showMs} showEn={settings.showEn} arFont={settings.arabicFont} tap={settings.wordAudio} tj={tajweed.rows.get(b.s)?.[v.n - 1]}
                      active={activeKey === `${b.s}:${v.n}`}
                      inRange={Boolean(target && target.to > target.n && target.s === b.s && v.n >= target.n && v.n <= target.to)}
                      bookmarked={Boolean(progress.bookmarks[`${b.s}:${v.n}`] && !progress.bookmarks[`${b.s}:${v.n}`].del)}
                      memorised={hasInRanges(memRanges, v.n)} />
                  ))}
                </div>
              </section>
            )
          }) : <MushafFlow blocks={shown} chapters={chapters} active={activeKey} bismillahOn={ui.intro === 'bismillah' ? ui.chapter : null} onPlay={actions.play} showHeadings={kind !== 'surah'} tajweed={tajweed.rows} />}
        </div>
      )}
      {pager && <ReaderPager {...pager} />}
      <ExcerptDialog target={excerpt} onClose={closeExcerpt} />
      {tip && <TajweedPopover tip={tip} onClose={closeTip} />}
      {TajweedPreview && settings.tajweed && <Suspense fallback={null}><TajweedPreview rows={tajweed.rows} /></Suspense>}
    </div>
  )
}
