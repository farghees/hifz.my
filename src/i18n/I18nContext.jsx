import { createContext, useContext, useEffect, useMemo } from 'react'
import { DEFAULT_LANG, LOCALES, makeT, normalizeLang } from './translate.js'

const Ctx = createContext({ lang: DEFAULT_LANG, locale: LOCALES[DEFAULT_LANG], t: makeT(DEFAULT_LANG) })

/** Controlled by `lang` (the app feeds it from settings). Also keeps <html lang> in step. */
export function I18nProvider({ lang, children }) {
  const l = normalizeLang(lang)
  const value = useMemo(() => ({ lang: l, locale: LOCALES[l], t: makeT(l) }), [l])
  useEffect(() => { document.documentElement.lang = l }, [l])
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

/** const t = useT();  t('key', { n }) */
export const useT = () => useContext(Ctx).t
/** { lang, locale }  (locale = BCP-47 tag for Intl formatting) */
export const useLang = () => useContext(Ctx)
