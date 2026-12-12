import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Close } from '../Icons.jsx'
import { useT } from '../../i18n/I18nContext.jsx'
import { popoverPos, TAJWEED_RULES } from '../../lib/tajweed.js'

/**
 * "What does this colour mean?" next to the tapped letter: swatch, rule name, one-line explanation (the legend's own
 * `tajweed.rule.<key>.label` / `.hint`). `tip` = { code, rect } from tajweedTapped. A non-modal dialog: closes on Escape, the
 * close button, or a press anywhere outside it (a press on another coloured span is left to the reader, which re-opens it there).
 */
export default function TajweedPopover({ tip, onClose }) {
  const t = useT()
  const ref = useRef(null)
  const [pos, setPos] = useState(null)
  const key = TAJWEED_RULES[tip.code].key

  useLayoutEffect(() => {
    const el = ref.current
    const bar = document.querySelector('.player')?.offsetHeight ?? 0
    setPos(popoverPos(tip.rect, { w: el.offsetWidth, h: el.offsetHeight }, { w: document.documentElement.clientWidth, h: window.innerHeight, bottom: bar }, { x: window.scrollX, y: window.scrollY }))
    el.querySelector('button').focus({ preventScroll: true })
  }, [tip])

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose() }
    const onDown = (e) => { if (!ref.current.contains(e.target) && !e.target.closest?.('[data-tj]')) onClose() }
    document.addEventListener('keydown', onKey)
    document.addEventListener('pointerdown', onDown)
    return () => { document.removeEventListener('keydown', onKey); document.removeEventListener('pointerdown', onDown) }
  }, [onClose])

  return createPortal(
    <div ref={ref} className="tj-pop" role="dialog" aria-label={t(`tajweed.rule.${key}.label`)} style={pos ?? { visibility: 'hidden' }}>
      <span className={`tj-sw tj-${tip.code}`} lang="ar" aria-hidden="true">ن</span>
      <span className="tj-name"><b>{t(`tajweed.rule.${key}.label`)}</b><small>{t(`tajweed.rule.${key}.hint`)}</small></span>
      <button className="icon-btn" onClick={onClose} aria-label={t('common.close')}><Close /></button>
    </div>,
    document.body,
  )
}
