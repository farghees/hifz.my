import PlaylistToggle from '../PlaylistToggle.jsx'
import StarBadge from '../StarBadge.jsx'

const PLACE = { makkah: 'Makki', madinah: 'Madani' }

export const Bismillah = () => (
  <p className="bismillah" lang="ar" dir="rtl" aria-label="Bismillahir Rahmanir Rahim">بِسْمِ ٱللَّهِ ٱلرَّحْمَـٰنِ ٱلرَّحِيمِ</p>
)

/** Surah title block. `compact` is used when a Juz/Page view crosses into a new surah. */
export default function SurahHeading({ ch, compact = false }) {
  return (
    <header className={'surah-head' + (compact ? ' compact' : '')}>
      <StarBadge n={ch.id} />
      <div className="sh-text">
        {compact ? <h2>{ch.name}</h2> : <h1>{ch.name}</h1>}
        <p className="sh-meaning">{ch.ms} <i lang="en">· {ch.en}</i></p>
        <p className="sh-meta"><span className={`chip place-${ch.place}`}>{PLACE[ch.place]}</span> {ch.n} ayat</p>
        <PlaylistToggle id={ch.id} name={ch.name} variant="chip" className="sh-pl" />
      </div>
      <p className="sh-ar" lang="ar" dir="rtl">{ch.ar}</p>
    </header>
  )
}
