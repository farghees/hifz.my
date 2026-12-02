// Surah meaning in the interface language. The data has Malay (ms) and English (en) meanings;
// Indonesian has no list of its own yet, so it reuses the Malay one. The Malay source carries trailing whitespace / newlines.
export const surahMeaning = (c, lang) => (lang === 'en' ? c.en : c.ms).trim()
