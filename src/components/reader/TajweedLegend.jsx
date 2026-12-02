import { useT } from '../../i18n/I18nContext.jsx'
import { TAJWEED_RULES } from '../../lib/tajweed.js'

const GROUPS = ['silent', 'mad', 'nun', 'mim', 'other']

/**
 * Key to the tajweed colours. Every rule is NAMED (colour is never the only signal), and the swatch is the same colour the
 * letters get in the text. Collapsed by default: it sits under the reading bar while tajweed colouring is on.
 * Rule names / hints / group titles come from the dictionaries (tajweed.* keys).
 */
export default function TajweedLegend({ className = '' }) {
  const t = useT()
  return (
    <details className={'tj-legend ' + className}>
      <summary>
        <span>{t('tajweed.legend')}</span>
        <span className="tj-strip" aria-hidden="true">{TAJWEED_RULES.map((r, i) => <b key={r.key} className={`tj-dot tj-${i}`} />)}</span>
      </summary>
      <div className="tj-groups">
        {GROUPS.map((g) => (
          <section key={g} aria-label={t(`tajweed.group.${g}`)}>
            <h4>{t(`tajweed.group.${g}`)}</h4>
            <ul>
              {TAJWEED_RULES.map((r, i) => (r.group === g ? (
                <li key={r.key}>
                  <span className={`tj-sw tj-${i}`} lang="ar" aria-hidden="true">ن</span>
                  <span className="tj-name"><b>{t(`tajweed.rule.${r.key}.label`)}</b><small>{t(`tajweed.rule.${r.key}.hint`)}</small></span>
                </li>
              ) : null))}
            </ul>
          </section>
        ))}
      </div>
    </details>
  )
}
