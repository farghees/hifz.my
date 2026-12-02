import { useEffect, useRef, useState } from 'react'
import { useAuth } from '../hooks/useAuth.jsx'
import { useSettings } from '../hooks/useSettings.jsx'
import { useT } from '../i18n/I18nContext.jsx'
import { initGis, loadGis } from '../lib/gis.js'

const mq = (q) => (typeof matchMedia === 'function' ? matchMedia(q) : null)

/** Same breakpoints as the old placeholder: icon only < 560px, short label < 1000px, full label above. */
const variantNow = () => (mq('(min-width: 1000px)')?.matches ? 'full' : mq('(min-width: 560px)')?.matches ? 'short' : 'icon')

/** Google's own button (rendered by GIS inside a Google iframe), or our dashed placeholder while it loads / if it cannot. */
export default function GoogleSignIn() {
  const { googleClientId, signIn } = useAuth()
  const { settings } = useSettings()
  const t = useT()
  const host = useRef(null)
  const [state, setState] = useState('loading') // loading | ready | failed
  const [attempt, setAttempt] = useState(0)
  const [variant, setVariant] = useState(variantNow)

  useEffect(() => {
    const lists = ['(min-width: 560px)', '(min-width: 1000px)'].map(mq).filter(Boolean)
    const on = () => setVariant(variantNow())
    lists.forEach((l) => l.addEventListener('change', on))
    return () => lists.forEach((l) => l.removeEventListener('change', on))
  }, [])

  const dark = settings.theme === 'system' ? Boolean(mq('(prefers-color-scheme: dark)')?.matches) : settings.theme === 'dark'
  useEffect(() => {
    let off = false
    loadGis().then((gid) => {
      if (off || !host.current) return
      initGis(gid, googleClientId, signIn)
      host.current.replaceChildren()
      gid.renderButton(host.current, {
        type: variant === 'icon' ? 'icon' : 'standard',
        text: variant === 'full' ? 'signin_with' : 'signin',
        theme: dark ? 'filled_black' : 'outline',
        shape: 'pill',
        size: 'medium',
        locale: settings.lang, // GIS draws its own button text: 'en' | 'ms' | 'id'
      })
      setState('ready')
    }).catch(() => { if (!off) setState('failed') })
    return () => { off = true }
  }, [googleClientId, signIn, variant, dark, attempt, settings.lang])

  const label = state === 'failed' ? t('auth.signInUnavailable') : t('auth.signIn')
  return (
    <div className="g-signin">
      <div ref={host} className="g-gis" hidden={state !== 'ready'} />
      {state !== 'ready' && (
        <button className="btn google sm" disabled={state === 'loading'} aria-label={label} title={label}
          onClick={() => { setState('loading'); setAttempt((n) => n + 1) }}>
          <span className="g-full" aria-hidden="true">{state === 'failed' ? t('auth.retryFull') : t('auth.signIn')}</span>
          <span className="g-short" aria-hidden="true">{state === 'failed' ? t('auth.retryShort') : t('auth.signInShort')}</span>
          <span className="g-glyph" aria-hidden="true">G</span>
        </button>
      )}
    </div>
  )
}
