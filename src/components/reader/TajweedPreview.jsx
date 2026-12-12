import { useState } from 'react'
import { Close } from '../Icons.jsx'
import { useClock, usePlayer } from '../../hooks/usePlayer.jsx'
import { useSettings } from '../../hooks/useSettings.jsx'
import { useT } from '../../i18n/I18nContext.jsx'
import { normalizeArabicFont } from '../../lib/arabicText.js'
import { countRules, nextVerse, previewAyah } from '../../lib/tajweedPreview.js'
import './tajweedPreview.css'

/**
 * While audio plays and the Tajwid switch is on: the rules of the UPCOMING verse (dot + name + count), from just before the
 * reciter starts it until a few seconds into it. Never pauses anything. `rows` = the reader's loaded tajweed data.
 * The live region is always mounted (so a screen reader announces the card when it appears); the card is shown by the timing in
 * lib/tajweedPreview.js and the close button hides it until the next verse.
 */
export default function TajweedPreview({ rows }) {
  const t = useT()
  const { ui } = usePlayer()
  const { settings } = useSettings()
  const [closed, setClosed] = useState(null)
  const ch = useClock((c) => c.ch)
  const n = useClock((c) => previewAyah({ intro: ui.intro, ayah: c.ayah, tMs: c.t * 1000, fromMs: c.from, toMs: c.to }))
  const v = ui.playing && n ? nextVerse(rows, ch, n) : null
  const key = v && `${v.s}:${v.n}`
  const rules = v && key !== closed ? countRules(v.flat[normalizeArabicFont(settings.arabicFont) === 'uthmani' ? 1 : 0] ?? v.flat[0]) : []
  return (
    <div className="tj-next-live" aria-live="polite">
      {rules.length > 0 && (
        <section className="tj-next" key={key} aria-label={t('tajweed.next', { n: v.s === ch ? v.n : key })}>
          <header>
            <b>{t('tajweed.next', { n: v.s === ch ? v.n : key })}</b>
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
