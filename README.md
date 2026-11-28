# Mushaf Hifz (hifz-full)

Full Al-Quran reader (React 19 + Vite 7, plain CSS tokens). Navy + gold by default (same tokens as hifz.my) with an ivory/navy/gold light variant, Figtree UI font and, for the Arabic, the same KFGQPC Uthmani Hafs font quran.com serves (Amiri Quran as an option in Settings; see `FONTS.md`). Live at `https://hifz.my/full/`.

## Commands
| | |
|---|---|
| `npm run dev` | dev server (base `/full/`) |
| `npm run build` | production build into `dist/` |
| `npm test` | vitest unit tests (timing, repeat/range, ranges, indexes, progress merge) |
| `npm run fetch-data` | re-download Quran text/translations from api.quran.com into `public/data/` (sequential, retried). Each verse stores `a` (text_uthmani) and `q` (text_qpc_hafs, verbatim). `-- --qpc-only` only adds `q` to existing files |
| `npm run verify-data` | checks `a` and `q` against api.quran.com for all 6,236 verses (different endpoints than fetch-data) |
| `npm run gen-word-segmentation` | regenerates `src/lib/joinedWords.js` + the word-count fixture from quran.com's word-by-word API, for both fields; the unit tests assert 6236/6236 |
| `npm run gen-sample-text` | regenerates `src/lib/sampleText.js` (Bismillah + settings sample, copied from the data) |
| `npm run fetch-fonts` | re-download Google Fonts woff2 into `src/assets/fonts/` (self-hosted) |
| `npm run preview` | serve `dist/` under `/full/` on :4179 (SPA fallback) |
| `npm run e2e` | Playwright end-to-end run against the preview (real network, muted audio) |

## Base path (one variable)
`HIFZ_BASE` (default `/full/`) feeds Vite's `base`; the router basename comes from `import.meta.env.BASE_URL`.
Move to the site root with `HIFZ_BASE=/ npm run build`. The server must `try_files {path} /index.html`.

## Layout
- `src/lib/` pure logic (timing, repeat state machine, ranges, indexes, text, api/data loaders) - unit tested
- `src/progress.js` local-first progress document with `load / save / merge` API (ready for a future Google-login sync)
- `src/hooks/` settings, data, player (`usePlayer.jsx`), reader effects, shortcuts
- `src/components/`, `src/pages/`, `src/styles/` UI

## Repeat semantics
- **Setiap ayat N kali**: every ayah plays N times in total, then playback moves on (infinity stays on the current ayah).
- **Julat A-B**: the ayah range loops N times (or forever), then playback continues past B. A range loop applies only in the chapter it was set for.
- The per-ayah repeat button loops exactly that ayah (range A-A, forever).

## Playlist ("Senarai Main")
`src/playlist.js` (document with load / save / merge, LWW) + `src/lib/playlistLogic.js` (order, shuffle, next/prev, ended -> advance; unit tested).
Surah-to-surah advance runs on the audio element's `ended` event (works with the screen locked), the next track metadata is prefetched, and the Media Session API
(title, qari, generated artwork, previous/next = playlist surah) is wired. Default qari is Sa'ud ash-Shuraim (qdc id 10); saved choices are kept.

## Screen wake lock
`useWakeLock` + pure `shouldHoldWakeLock` (`src/lib/wakeLock.js`): held while audio plays or for 2 min after the last scroll/touch/key on a surah/juz/page view;
re-acquired on `visibilitychange`; no-op where unsupported; toggle "Kekalkan skrin menyala" in settings (default on).
