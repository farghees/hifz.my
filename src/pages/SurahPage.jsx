import { useMemo } from 'react'
import { useParams } from 'react-router-dom'
import Reader from '../components/reader/Reader.jsx'
import { useChapters } from '../hooks/useData.jsx'
import { useT } from '../i18n/I18nContext.jsx'
import { useTitle } from '../hooks/useTitle.js'
import { parseAyahParam } from '../lib/excerpt.js'
import { rangesForSurah } from '../lib/indexes.js'
import NotFound from './NotFound.jsx'

export default function SurahPage() {
  const { id: rawId, ayah: rawAyah } = useParams()
  const { chapters } = useChapters()
  const id = /^\d+$/.test(rawId) ? Number(rawId) : 0
  const ch = chapters.find((c) => c.id === id)
  const t = useT()
  useTitle(ch ? `${ch.name} (${ch.ar})` : t('title.surah'))
  const ranges = useMemo(() => rangesForSurah(chapters, id), [chapters, id])
  if (!ch) return <NotFound what="surah" />
  const link = (c, sub) => (c ? { to: `/surah/${c.id}`, label: `${c.id}. ${c.name}`, sub } : null)
  const a = parseAyahParam(rawAyah, ch.n)
  const target = a ? { s: id, n: a.from, to: a.to } : null
  return (
    <Reader kind="surah" id={id} ranges={ranges} target={target}
      pager={{ prev: link(chapters.find((c) => c.id === id - 1), t('surah.prev')), next: link(chapters.find((c) => c.id === id + 1), t('surah.next')), label: t('surah.nav') }} />
  )
}
