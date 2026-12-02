import { useEffect, useRef } from 'react'
import { useT } from '../i18n/I18nContext.jsx'
import { Close } from './Icons.jsx'

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea, [tabindex]:not([tabindex="-1"])'

/** Accessible modal: Escape closes, Tab is trapped, focus returns to the opener. variant: 'drawer' | 'dialog' */
export default function Modal({ open, onClose, title, variant = 'dialog', children, labelClose }) {
  const t = useT()
  const ref = useRef(null)
  useEffect(() => {
    if (!open) return
    const opener = document.activeElement
    const root = ref.current
    const items = () => [...root.querySelectorAll(FOCUSABLE)]
    ;(items()[1] ?? items()[0])?.focus()
    const onKey = (e) => {
      if (e.key === 'Escape') { e.stopPropagation(); onClose() }
      if (e.key !== 'Tab') return
      const f = items()
      if (!f.length) return
      const first = f[0]
      const last = f[f.length - 1]
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus() }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus() }
    }
    document.addEventListener('keydown', onKey)
    document.documentElement.classList.add('modal-open')
    return () => {
      document.removeEventListener('keydown', onKey)
      document.documentElement.classList.remove('modal-open')
      opener?.focus?.()
    }
  }, [open, onClose])
  if (!open) return null
  return (
    <div className={`modal-wrap modal-${variant}`} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" role="dialog" aria-modal="true" aria-label={title} ref={ref}>
        <div className="modal-head">
          <h2>{title}</h2>
          <button className="icon-btn" onClick={onClose} aria-label={labelClose ?? t('common.close')}><Close /></button>
        </div>
        <div className="modal-body">{children}</div>
      </div>
    </div>
  )
}
