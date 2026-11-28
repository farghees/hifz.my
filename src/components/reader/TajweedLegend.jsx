import { TAJWEED_RULES } from '../../lib/tajweed.js'

const GROUPS = [
  { id: 'silent', title: 'Tidak dibaca' },
  { id: 'mad', title: 'Mad (bacaan panjang)' },
  { id: 'nun', title: 'Nun sakinah & tanwin' },
  { id: 'mim', title: 'Mim sakinah' },
  { id: 'other', title: 'Lain-lain' },
]

/**
 * Key to the tajweed colours. Every rule is NAMED (colour is never the only signal), and the swatch is the same colour the
 * letters get in the text. Collapsed by default: it sits under the reading bar while "Tajwid berwarna" is on.
 */
export default function TajweedLegend({ className = '' }) {
  return (
    <details className={'tj-legend ' + className}>
      <summary>
        <span>Petunjuk warna tajwid <i lang="en">· Tajweed key</i></span>
        <span className="tj-strip" aria-hidden="true">{TAJWEED_RULES.map((r, i) => <b key={r.key} className={`tj-dot tj-${i}`} />)}</span>
      </summary>
      <div className="tj-groups">
        {GROUPS.map((g) => (
          <section key={g.id} aria-label={g.title}>
            <h4>{g.title}</h4>
            <ul>
              {TAJWEED_RULES.map((r, i) => (r.group === g.id ? (
                <li key={r.key}>
                  <span className={`tj-sw tj-${i}`} lang="ar" aria-hidden="true">ن</span>
                  <span className="tj-name"><b>{r.label}</b><small>{r.hint}</small></span>
                </li>
              ) : null))}
            </ul>
          </section>
        ))}
      </div>
    </details>
  )
}
