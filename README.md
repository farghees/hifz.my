# Mushaf Hifz (hifz-full)

Full Al-Quran reader (React 19 + Vite 7, plain CSS tokens). Navy + gold by default (same tokens as hifz.my) with an ivory/navy/gold light variant, Figtree UI font and, for the Arabic, the same KFGQPC Uthmani Hafs font quran.com serves (Amiri Quran as an option in Settings; see `FONTS.md`). Live at `https://hifz.my/` (the previous version is at `/faris/`; `/full/*` 301-redirects to `/*`).

## Commands
| | |
|---|---|
| `npm run dev` | dev server (base `/`) |
| `npm run build` | production build into `dist/` |
| `npm test` | vitest unit tests (timing, repeat/range, ranges, indexes, progress merge) |
| `npm run fetch-data` | re-download Quran text/translations from api.quran.com into `public/data/` (sequential, retried). Each verse stores `a` (text_uthmani) and `q` (text_qpc_hafs, verbatim). `-- --qpc-only` only adds `q` to existing files |
| `npm run verify-data` | checks `a` and `q` against api.quran.com for all 6,236 verses (different endpoints than fetch-data) |
| `npm run gen-word-segmentation` | regenerates `src/lib/joinedWords.js` + the word-count fixture from quran.com's word-by-word API, for both fields; the unit tests assert 6236/6236 |
| `npm run fetch-tajweed` | regenerates `public/data/tajweed/{1..114}.json` (colour-coded tajweed ranges) from quran.com's `text_uthmani_tajweed`; fails on any unexpected markup or mis-mapped letter |
| `npm run verify-word-audio` | checks the word-by-word clip number of ALL 77,429 words against quran.com's `audio_url` (`-- --probe` also HEADs the one clip quran.com leaves null, `-- --fixture` rewrites the unit-test fixture) |
| `npm run gen-sample-text` | regenerates `src/lib/sampleText.js` (Bismillah + settings sample, copied from the data) |
| `npm run fetch-fonts` | re-download Google Fonts woff2 into `src/assets/fonts/` (self-hosted) |
| `npm run preview` | serve `dist/` under `/` on :4179 (SPA fallback) |
| `npm run e2e` | Playwright end-to-end run against the preview (real network, muted audio) |

## Base path (one variable)
`HIFZ_BASE` (default `/`) feeds Vite's `base`; the router basename comes from `import.meta.env.BASE_URL`.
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


## Belajar mengaji: tap-to-hear and tajwid berwarna (Settings > "Bantuan mengaji", also chips in the reading bar)
### Ketik perkataan untuk dengar (default on)
- Tapping a word plays quran.com's word-by-word clip `https://audio.qurancdn.com/wbw/SSS_AAA_WWW.mp3` (`src/lib/wordAudio.js`, `src/lib/wordPlayer.js`, `src/hooks/useWordAudio.js`). One delegated click handler on the reader list; the sounding word gets `.w.hear`.
- **WWW is not the word index.** quran.com numbers every waqf / sajdah / hizb sign that Uthmani writes as its own token (2:7: the 7th word is clip 008). `wordAudioPositions(text_uthmani)` reproduces that numbering (one number per run of signs; 2:181 is an explicit exception) and `npm run verify-word-audio` proves it against the API for all 77,429 words. Word *order* reuses `splitWordsEx` (the quran.com-aligned splitter), for both stored fields.
- With the recitation playing, the word pauses it and the recitation resumes afterwards; if it was paused it stays paused. Pressing play while a word sounds cuts the word.
- Verse view had no tap action before. In **Mushaf view** a tap on the text used to play the ayah: now a tap on a *word* plays the word, a tap elsewhere on the ayah and the `۝` mark still play the ayah; switch the setting off for the old behaviour everywhere. Selecting text never triggers a clip.
### Tajwid berwarna (default off)
- `text_uthmani_tajweed` is **not** the text the reader shows (different sukun / dagger-alif / yeh spellings and private carrier letters for quran.com's tajweed font), so its HTML is never rendered. `scripts/fetch-tajweed.mjs` parses it with a strict tokenizer (`src/lib/tajweed.js`), aligns the letters onto our own `a` and `q` (`src/lib/tajweedAlign.js`, verified per verse) and ships only `[gap, length, rule]` ranges in `public/data/tajweed/{surah}.json`, fetched only while the setting is on. The reader slices its own text with them and renders plain `<span class="tj tj-N">` (colour only: no padding/margin/border, so Arabic joining is kept). No `innerHTML` anywhere.
- 17 rules, Malay names + hints in `TAJWEED_RULES` (append-only: the numeric codes are baked into the data) and a legend under the reading bar / in Settings. Colours are `--tj-N` tokens per theme, each >= 4.5:1 against every surface it can sit on; while colours are on the current-word wash is lighter so they stay readable on it.
