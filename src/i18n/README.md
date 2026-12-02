# Interface languages

`en` (default), `ms` (Bahasa Melayu), `id` (Bahasa Indonesia). Quran text, Arabic surah names and reciter names are never translated.
The language is the `lang` setting (persisted with the other settings in localStorage `hifz.full.settings.v1`), switched from the
header picker or the settings drawer, and mirrored to `<html lang>`.

- `translate.js` — pure core: dictionaries, `translate(lang, key, params)`, `makeT(lang)`, `format()`.
- `I18nContext.jsx` — `I18nProvider` and the hooks: `const t = useT()`, `const { lang, locale } = useLang()`.
- `meaning.js` — `surahMeaning(chapter, lang)`: English meaning for `en`, Malay for `ms` and (no Indonesian list in the data) `id`.
- `en.js` / `ms.js` / `id.js` — flat `{ 'section.key': 'text' }` dictionaries.

Text syntax: `{name}` interpolation and ICU-style plurals, `{n, plural, one {# verse} other {# verses}}` (`#` = the number, `=0 {…}` supported).
A key missing in the active language falls back to English; a key missing everywhere renders as an empty string in production
(the key itself in development, with a console warning), so a raw key never reaches users.

## Add a language (e.g. `xx`)

1. Copy `en.js` to `xx.js` and translate every value (keep the `{placeholders}`; plural categories follow the language's CLDR rules).
2. In `translate.js`: import it, add it to `DICTIONARIES`, `LANG_NAMES` (its own name, never translated) and `LOCALES` (BCP-47 tag for Intl).
3. In `meaning.js`: add its surah meanings if the data has them (otherwise it reuses Malay).
4. `index.html`: add the code to the `s.lang === 'ms' || …` check in the pre-paint script.
5. `npx vitest run src/i18n` — the tests require the same key set and the same `{placeholders}` as English, and that every `t('…')` used in `src/` exists.

## Add a string

Add the key to all three dictionaries, use `t('section.key', { n })` in the component. Keys built at run time
(`tajweed.rule.<key>.label`, `tajweed.group.<id>`, `place.<place>`) are checked by the tests for completeness.
