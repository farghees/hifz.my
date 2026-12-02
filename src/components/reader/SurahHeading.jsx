import { useSettings } from '../../hooks/useSettings.jsx'
import { useLang, useT } from '../../i18n/I18nContext.jsx'
import { surahMeaning } from '../../i18n/meaning.js'
import { BISMILLAH } from '../../lib/sampleText.js'
import { pickText } from '../../lib/arabicText.js'
import PlaylistToggle from '../PlaylistToggle.jsx'
import StarBadge from '../StarBadge.jsx'

/** `active`: the Bismillah is being recited right now (the player's intro clip) -> highlighted. */
export function Bismillah({ active = false }) {
  const { settings } = useSettings()
  return <p className={'bismillah' + (active ? ' on' : '')} lang="ar" dir="rtl" aria-label="Bismillahir Rahmanir Rahim">{pickText(BISMILLAH, settings.arabicFont)}</p>
}

/** Surah title block. `compact` is used when a Juz/Page view crosses into a new surah. */
export default function SurahHeading({ ch, compact = false }) {
  const t = useT()
  const { lang } = useLang()
  return (
    <header className={'surah-head' + (compact ? ' compact' : '')}>
      <StarBadge n={ch.id} />
      <div className="sh-text">
        {compact ? <h2>{ch.name}</h2> : <h1>{ch.name}</h1>}
        <p className="sh-meaning">{surahMeaning(ch, lang)}</p>
        <p className="sh-meta"><span className={`chip place-${ch.place}`}>{t(`place.${ch.place}`)}</span> {t('surah.verses', { n: ch.n })}</p>
        <PlaylistToggle id={ch.id} name={ch.name} variant="chip" className="sh-pl" />
      </div>
      <p className="sh-ar" lang="ar" dir="rtl">{ch.ar}</p>
    </header>
  )
}
