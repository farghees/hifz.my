import { useState } from 'react'
import { Close } from '../Icons.jsx'
import { useClock, usePlayer } from '../../hooks/usePlayer.jsx'
import { useSettings } from '../../hooks/useSettings.jsx'
import { useT } from '../../i18n/I18nContext.jsx'
import { normalizeArabicFont } from '../../lib/arabicText.js'
import { countRules, currentVerse, previewAyah } from '../../lib/tajweedPreview.js'
import './tajweedPreview.css'

/**
 * While audio plays and the Tajwid switch is on: the rules of the PLAYING verse (dot + name + count) for as long as it plays
 * (verse 1 during the Bismillah pre-roll). Never pauses anything. `rows` = the reader's loaded tajweed data.
 * The live region is always mounted (so a screen reader announces the card when it appears); the card follows the playing verse (lib/tajweedPreview.js) and the close button hides it until the next verse.
 */
export default function TajweedPreview({ rows }) {
  const t = useT()
  const { ui } = usePlayer()
  const { settings } = useSettings()
  const [closed, setClosed] = useState(null)
  const ch = useClock((c) => c.ch)
  const n = useClock((c) => previewAyah({ intro: ui.intro, ayah: c.ayah }))
  const v = ui.playing && n ? currentVerse(rows, ch, n) : null
  const key = v && `${v.s}:${v.n}`
  const rules = v && key !== closed ? countRules(v.flat[normalizeArabicFont(settings.arabicFont) === 'uthmani' ? 1 : 0] ?? v.flat[0]) : []
  return (
    <div className="tj-next-live" aria-live="polite">
      {rules.length > 0 && (
        <section className="tj-next" key={key} aria-label={t('tajweed.current', { n: v.n })}>
          <header>
            <b>{t('tajweed.current', { n: v.n })}</b>
            <button className="icon-btn" onClick={() => setClosed(key)} aria-label={t('common.close')}><Close /></button>
          </header>
          <ul>
            {rules.map((r) => (
              <li key={r.code}>
                <b className={`tj-dot tj-${r.code}`} aria-hidden="true" />
                <span>{t(`tajweed.rule.${r.key}.label`)}</span>
                <small>×{r.count}</small>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}
