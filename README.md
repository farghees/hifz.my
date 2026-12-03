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
| `npm run build-bismillah` | regenerates the self-hosted Bismillah clips `public/audio/bismillah/<reciterId>.mp3` + `manifest.json` (ffmpeg + network; the mp3s are gitignored, see AUDIO.md and Deploy) |
| `npm run preview` | serve `dist/` under `/` on :4179 (SPA fallback) |
| `npm run e2e` | Playwright end-to-end run against the preview (real network, muted audio) |

## Deploy (static build)
The build must contain the Bismillah clips, and they are **gitignored** (QDC recitation audio, not for the public repo; only `public/audio/bismillah/manifest.json` is committed). Vite copies `public/` into `dist/`, so a build made from a clean checkout or a git worktree has a manifest but no mp3s, and the player then quietly falls back to the timed cut. Deploy procedure used on hifz.my:
1. `git worktree add --detach <wt> <commit>` and `ln -s <repo>/node_modules <wt>/node_modules` (the working tree stays out of the build).
2. **Put the clips into the worktree**: `cp <repo>/public/audio/bismillah/*.mp3 <wt>/public/audio/bismillah/` (or `cd <wt> && npm run build-bismillah` to regenerate them, which also rewrites the manifest: it should come out identical).
3. In `<wt>`: `npx vitest run`, `npm run build`, then check `ls dist/audio/bismillah/*.mp3 | wc -l` (13 today).
4. `sudo rsync -a --delete <wt>/dist/ /srv/hifz.root/`; `systemctl --user restart hifz-api` only if `server/` changed.
5. Verify: `curl -sI https://hifz.my/audio/bismillah/10.mp3` is `200` + `audio/mpeg`, and play a surah from verse 1 in a browser (e2e: `E2E_BASE=https://hifz.my E2E_ONLY=Bismillah npm run e2e`); then `git push origin HEAD:master` and remove the worktree.

## Base path (one variable)
`HIFZ_BASE` (default `/`) feeds Vite's `base`; the router basename comes from `import.meta.env.BASE_URL`.
Move to the site root with `HIFZ_BASE=/ npm run build`. The server must `try_files {path} /index.html`.

## Layout
- `src/lib/` pure logic (timing, repeat state machine, ranges, indexes, text, api/data loaders) - unit tested
- `src/progress.js` local-first progress document with `load / save / merge` API (also used by the server for Google-login sync, see below)
- `src/hooks/` settings, data, player (`usePlayer.jsx`), reader effects, shortcuts
- `src/components/`, `src/pages/`, `src/styles/` UI

## Interface languages (English default, Bahasa Melayu, Bahasa Indonesia)
Every UI string comes from `src/i18n/{en,ms,id}.js` (`useT()` in components, `<html lang>` follows the choice). New visitors, and returning ones who never chose, get **English**; the picker is in the header (EN / MS / ID, from 380 px wide up; hidden when signed in on a phone) and at the top of Settings, and the choice persists in the settings (`lang`). Quran text, Arabic surah names and reciter names are never translated. A unit test requires the same keys and `{placeholders}` in all three dictionaries and that every `t('key')` used in `src/` exists. The UI labels quoted in the sections below ("Senarai Main", "Tajwid berwarna", ...) are the Malay ones. How to add a language or a string: `src/i18n/README.md`. The e2e suites seed `lang: 'ms'` (`newPage({ lang })`, `lang: null` = first-time visitor) and `suite-i18n.mjs` covers English, Indonesian and the switching.

## Google login, progress and playlist sync (optional)
Guests keep the local-only app exactly as before. With the API running and a Google Client ID configured, the header shows Google's sign-in button; signed-in users get their reading progress, bookmarks and playlist ("Senarai Main") synced to the server. **Everything synced follows the Google account, not the browser**, and nothing is lost when switching between guest and account or between accounts:
- **Ownership tag.** Each local copy (playlist; progress, which holds the bookmarks) carries an owner in a small sibling localStorage key (`hifz.full.playlist.owner.v1`, `hifz.full.progress.owner.v1`; `src/lib/owner.js`): the account's Google `sub` (never the email), or nothing = `guest`. Data saved before tagging existed has no tag and is treated as a guest copy. After a successful sign-in pull the copy is tagged with the account's `sub`.
- **Sign-in merge, by who owns the local copy.** *Same account*: the usual merge (progress and bookmarks are a union; the playlist keeps the whole document with the newer `updatedAt`, so a deliberate clear on this device still sticks; ties broken deterministically; a client clock more than a day ahead is clamped by the server). *Guest*: a union into the account's data, so nothing the guest did is lost and nothing of the account is dropped. For the playlist (`mergeGuestPlaylist`) that is the account's items first, then the guest's items that are not there yet (same item id), the guest's `clearedAt` ignored; progress and bookmarks use their existing union. *Another account*: the local copy is discarded and the server copy is taken, so one account's data never reaches another's (this also covers a session that expired and a different account signing in afterwards; the expired session's unsent edits stay local, tagged with the old owner, until the same account signs in again).
- **Sign-out** resets the local playlist, progress and bookmarks to empty (written through at once, nothing is pushed, the server data is untouched) and the browser is a guest again; signing back in restores everything from the account. A sign-out made while offline loses the last few seconds of edits that had not been sent yet.
- **First pull before first push.** If the first pull fails (offline), nothing is PUT until it has succeeded, so a copy is never pushed to an account under the wrong rule.
- **Flow**: Google Identity Services returns an ID token (JWT) in the browser, the frontend POSTs it to `/api/auth/google`, the server verifies it against Google's JWKS (`jose`; signature, `aud` = our Client ID, `iss`, `exp`), upserts the user by `sub` and sets an `HttpOnly; Secure; SameSite=Lax` session cookie (`hifz_sid`, 30 days, only its SHA-256 is stored). No client secret exists anywhere. The Client ID is the only missing piece: until it is set, `/api/config` returns `null` and the button stays "akan datang".
- **Resume reading** is the `lastRead` field (`{surah, ayah, t, via}`) of the synced progress document (newer wins), so a new device resumes at the account's last surah and verse; the home screen's "Continue reading" card (`ContinueCard`) links to `/surah/<s>/<a>` (verse, not page). It is reset on sign-out like the rest.
- **Sign-in prompt** (`src/components/SignInPrompt.jsx`): guests only, and only when a Client ID is configured, see a short dismissible line (en/ms/id) in the playlist panel and on the home screen saying Google (Gmail) sign-in saves the playlist and resumes the last surah and verse; the real Google button is inside it. Dismissal is per spot, per browser (`hifz.full.signinPrompt.v1`, not synced). Hidden when signed in.
- **Server** (`server/`, plain Node 24: `node:http`, `node:sqlite`, one dependency `jose`): `GET /api/config`, `POST /api/auth/google`, `GET /api/me`, `POST /api/auth/logout`, `GET|PUT /api/progress`, `GET|PUT /api/playlist`, `GET /api/health` (the user object of login and `/api/me` carries the account's `sub`, which the client uses as the ownership tag). JSON only, `Cache-Control: no-store`, 256 KB body cap, Origin check on POST/PUT/DELETE, 20 logins/min per IP, 60 PUTs/min per session and document, playlists capped at 500 items. It imports `src/progress.js` and `src/playlist.js` for `sanitize*` / `merge*` so client and server merge identically.
- **Frontend**: `src/hooks/useAuth.jsx` (session), `src/components/GoogleSignIn.jsx` + `src/lib/gis.js` (loads `accounts.google.com/gsi/client` only when a Client ID exists), `src/lib/syncProgress.js` (generic `createDocSync`; `src/lib/syncPlaylist.js` binds it to the playlist; sync on login/app load, push ~3 s after a change and on `visibilitychange` -> hidden with `keepalive`, retry with back-off, never touches local data on failure), `src/lib/authApi.js`.
- **Run / configure** (ops files are in `server/`, nothing is installed or deployed by the repo):
  1. Google Cloud Console: create an OAuth 2.0 *Web* client, authorised JavaScript origins `https://hifz.my` and `https://www.hifz.my`.
  2. `cp server/api.env.example ~/.config/hifz/api.env`, set `GOOGLE_CLIENT_ID`.
  3. Install `server/hifz-api.service` as a systemd user unit (steps at the top of the file); the API listens on `127.0.0.1:8097`, data in `~/.local/share/hifz/hifz.db`.
  4. Put `server/Caddy.snippet` (`handle /api/*` -> `reverse_proxy 127.0.0.1:8097`) before the SPA catch-all in the `hifz.my` block, reload Caddy.
- **Tests**: `npm test` covers the verifier (good / wrong `aud` / wrong `iss` / expired / bad signature, against a locally generated JWKS passed in as a parameter: there is no bypass switch), sessions, Origin check, body cap, rate limit, two-device merge and the client sync logic. `npm run e2e` includes `suite-login.mjs`, which drives the real build and real server code with a stubbed GIS script.

## Repeat semantics
- **Setiap ayat N kali**: every ayah plays N times in total, then playback moves on (infinity stays on the current ayah).
- **Julat A-B**: the ayah range loops N times (or forever), then playback continues past B. A range loop applies only in the chapter it was set for.
- The per-ayah repeat button loops exactly that ayah (range A-A, forever).

## Playlist ("Senarai Main")
**Starter set.** An empty, not-yet-dismissed playlist offers a hardcoded starter (`STARTER` in `src/lib/playlistLogic.js`): Al-Baqarah 285-286, As-Sajdah, Al-Mulk, Al-Kahf 1-10, Al-Kahf 101-110, Ya-Sin, Al-Waqi'ah, Ad-Dukhan (5 surahs + 3 excerpts). It is only ever added by tapping the button on an empty list (`playlistActions.addStarter`), is hidden for signed-in users until the first sync finished (so an unpulled empty list is never overwritten), and an untouched starter that a guest brings to an account that already has a list is ignored in the guest merge (`mergeGuestPlaylist`), so it never duplicates or resurrects items. A tip under the title explains how to add a verse range (Save excerpt icon beside a verse, From/To verse, Add to Playlist).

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
