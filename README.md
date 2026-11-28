# Mushaf Hifz (hifz-full)

Full Al-Quran reader (React 19 + Vite 7, plain CSS tokens). Original design, served for testing at `https://hifz.my/full/`.

## Commands
| | |
|---|---|
| `npm run dev` | dev server (base `/full/`) |
| `npm run build` | production build into `dist/` |
| `npm test` | vitest unit tests (timing, repeat/range, ranges, indexes, progress merge) |
| `npm run fetch-data` | re-download Quran text/translations from api.quran.com into `public/data/` (sequential, retried) |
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
