import { useState } from 'react'
import { useAuth } from '../hooks/useAuth.jsx'
import { useT } from '../i18n/I18nContext.jsx'
import { readJson, writeJson } from '../lib/storage.js'
import GoogleSignIn from './GoogleSignIn.jsx'

const KEY = 'hifz.full.signinPrompt.v1' // { [spot]: true } once dismissed there; a per-browser convenience, never synced

const dismissedAt = (spot) => {
  const v = readJson(KEY, {})
  return Boolean(v && typeof v === 'object' && v[spot])
}

/**
 * "Sign in with Google (Gmail) to save your playlist and continue where you stopped on any device." For guests only, and only
 * when login exists at all (a Google client id is configured). The button inside is the real Google sign-in (same one as the
 * header); the cross closes this spot for good on this browser. `spot` names where it sits ('playlist' | 'home').
 */
export default function SignInPrompt({ spot }) {
  const { googleClientId, user } = useAuth()
  const t = useT()
  const [hidden, setHidden] = useState(() => dismissedAt(spot))
  if (!googleClientId || user || hidden) return null
  const dismiss = () => {
    setHidden(true)
    const v = readJson(KEY, {})
    writeJson(KEY, { ...(v && typeof v === 'object' ? v : {}), [spot]: true })
  }
  return (
    <aside className={`signin-prompt signin-prompt-${spot}`} aria-label={t('auth.promptLabel')}>
      <p>{t('auth.prompt')}</p>
      <div className="signin-prompt-actions">
        <GoogleSignIn />
        <button type="button" className="signin-prompt-x" onClick={dismiss} aria-label={t('auth.promptDismiss')} title={t('auth.promptDismiss')}><span aria-hidden="true">×</span></button>
      </div>
    </aside>
  )
}
