# Audio notes

All audio streams straight from the sources (never proxied): chapter files from `download.quranicaudio.com` (URLs from the
QDC API, `api.qurancdn.com/api/qdc/audio`). One `<audio>` element plays the chapter file; a second one plays short intro
clips (below) and hands over to the first. **One owner-approved exception to "stream straight from the source":** the Bismillah
clips below are pre-trimmed mp3s of the QDC recitation that we host ourselves (`/audio/bismillah/<reciterId>.mp3`); they are
generated locally by `npm run build-bismillah` and are **not committed** to the public repo (gitignored), only their manifest is.

## Bismillah before a surah

The QDC chapter files omit the Bismillah for most reciters (verse 1 starts at ~0 ms, e.g. Shuraim 67:1 first word at 41 ms,
Afasy at 0 ms). So before a surah is played from ayah 1 the player recites the SAME reciter's Bismillah, cut from their
chapter-1 file (the 1:1 window of `verse_timings`, ending at the last word of 1:1 + 200 ms but at least 120 ms (`GUARD_MS`)
before 1:2 opens, and never less than 60 ms (`MIN_TAIL_MS`) after the last word), then the surah's own file takes over (it is
loaded and seeked to ayah 1 while the clip plays; one `play()` call at the hand-over).

Why the guard: Shuraim's 1:1 ends (last word 2551 ms) + 200 ms = 2751 ms, exactly where his 1:2 opens (his file has digital
silence 2730-2750 ms, then the attack of "Al-hamdu" at 2750 ms, speech level by 2780 ms). A timed clip is stopped from JS (a
25 ms timer, backed up by `timeupdate`), which overshoots: measured in Chromium 2-22 ms of "Al-hamdu" after the Bismillah, and
60-160 ms with the timer throttled. The timed cut therefore ends `GUARD_MS` (120 ms) before 1:2 (paused at 2.636-2.653 s, 2.636-2.714 s
throttled), which makes the overshoot small but not impossible (a media-fragment `#t=` end was tested: 23-150 ms late, no better).

### Self-hosted pre-trimmed clips (the exact fix)

`npm run build-bismillah` (`scripts/build-bismillah-clips.mjs`, needs ffmpeg + network) writes, for every QDC reciter the app offers
except those whose surah files already open with the Bismillah (97), `public/audio/bismillah/<reciterId>.mp3` and
`public/audio/bismillah/manifest.json` (`reciterId -> { file, durationMs, source: { reciterId, from, to } }`). Per reciter it downloads the
chapter-1 file, takes `{from, to}` from the same `bismillahClip()` the timed cut uses (honouring `BISMILLAH_SOURCE_ALIAS`: 173 gets
a copy of 7's clip), decodes and cuts by **sample** (`atrim=start_sample:end_sample`, so no frame snapping), fades 15 ms in and 30 ms out,
and encodes mp3 (libmp3lame, 96 kbps, no tags). It then checks each clip with ffprobe (codec; duration within 80 ms of the window, the rest is
mp3 header padding: the decoded length is exact) and that the last 100 ms is >= 15 dB below the speech level (mean volume); measured tails are
-41 to -91 dB against speech at -16 to -30 dB.
`scripts/verify-bismillah-clips.py` (faster-whisper; on this machine `~/.local/share/cma-video/.venv/bin/python scripts/verify-bismillah-clips.py`)
transcribes every clip and requires exactly "بسم الله الرحمن الرحيم" (nothing from 1:2). Last run: 12 exact; AbdulBaset Mujawwad (1) reads
"اسم" for the first word (whisper-small mishearing of his long melodic "bismi"; four words, nothing after, so `OK~` in the script).
Alignment was also checked against the source: cross-correlating the decoded clip with the source window gives lag 0 samples
(SNR 20-24 dB, lossy re-encode) and a decoded length equal to the window (Shuraim 2631.0 ms; 1:2 opens at 2751 ms).

Playback: when the manifest lists the reciter, the intro element loads `/audio/bismillah/<id>.mp3`, plays it to its end and the chapter file
takes over on `ended` (no stop timer; the same element and the same `pre.play()` / hand-over mechanism as before, so the iOS Safari
autoplay chain is unchanged). The header Bismillah stays lit and no ayah is lit while it plays. The surah-file "already has it" check
uses the manifest's source window. **Fallback:** no manifest (or no entry for the reciter), or the clip fails to load -> the timed cut from the
reciter's chapter-1 file, exactly as before (`decideBismillah({ staticClip })` in `lib/bismillah.js`, `lib/bismillahClips.js`). To change a cut
(`TAIL_MS`, `GUARD_MS`, an alias), edit `lib/bismillah.js` and run `npm run build-bismillah` again; the mp3s must also be present in what is deployed
(see README "Deploy").

When: whole-surah playback, playlist surah items, auto-advance, playlist ranges that start at ayah 1, step to the next
surah. Never: surah 1 (its ayah 1 is the Bismillah), surah 9, ranges starting after ayah 1, a jump/seek into the middle
of a surah, "repeat this ayah" loops, a qari switch mid-play, or with the Settings toggle "Baca Bismillah sebelum surah" off
(default on). While it plays the header Bismillah is lit, no ayah is lit and the lock-screen title names the surah only.
The reciter's chapter-1 timings are cached (session) and prefetched.

### Which reciters needed it (derived from the data, `npm run probe-bismillah`, decided in `src/lib/bismillah.js`)

A surah file "already has the Bismillah" when its ayah 1 starts only after a preamble about as long as the reciter's own
Bismillah (>= 60 %). Probed on chapters 67, 32 and 2 for all 14 QDC reciters, and the preamble checked in the audio
(is it sound or silence):

- **Already contain the Bismillah (no clip): 97 Yasser Ad-Dussary** only. His ayah 1 starts at 7.39 s (67), 3.16 s (32),
  3.08 s (2) against a 2.8 s Bismillah, and the audio is audible (84-94 %) all through that preamble.
- **Need the prepended clip (13):** 2 and 1 AbdulBaset (Murattal / Mujawwad), 3 as-Sudais, 4 ash-Shatri, 5 ar-Rifai,
  6 / 12 Al-Husary (Murattal / Muallim), 10 Shuraim, 161 Al Tunaiji, 7 Afasy, 9 / 168 al-Minshawi (Murattal / Kids repeat),
  173 Afasy (streaming). Their verse 1 starts at 0-0.1 s. AbdulBaset Mujawwad (1) starts at 2.05 s (67) / 3.30 s (32) but that
  lead-in is silent (3 % audible) and shorter than his 6.3 s Bismillah, so it is not one.
- **173 Afasy (streaming)**: its chapter-1 file has no usable 1:1 (QDC lists 80-80 ms, the file starts at 1:2), so it
  borrows the Bismillah of the same person's other recording, reciter 7 (`BISMILLAH_SOURCE_ALIAS`).

## Ta'awwudh before a playlist excerpt that starts mid-surah

Playlist items that are excerpts (petikan) starting after ayah 1 recite the Ta'awwudh first, then the excerpt (no Bismillah
mid-surah: the common practice). Items starting at ayah 1 keep the Bismillah behaviour only. It plays once per item start
(not on ayah repeats / A-B loops), works with shuffle and repeat, the lock-screen title stays the item name, no ayah is lit
during the clip, and the clip is preloaded while the previous item plays. Settings: "Baca Ta'awwuz sebelum petikan" (default on).
Logic: `src/lib/intro.js` (`planIntro`, `taawwudhClip`).

QDC has no Ta'awwudh. The clips are **real recordings** from everyayah.com (`https://everyayah.com/data/<folder>/audhubillah.mp3`,
`audio/mpeg`, `Access-Control-Allow-Origin: *`), streamed directly by the `<audio>` element (no proxy, no synthesis); the e2e
suite fetches both URLs and plays the clip in the page.

| QDC reciters | Clip | Source URL |
|---|---|---|
| 7 Afasy (Murattal), 173 Afasy (streaming) | their own | https://everyayah.com/data/Alafasy_128kbps/audhubillah.mp3 (109,214 B, 6.8 s) |
| 4 Abu Bakr al-Shatri | their own | https://everyayah.com/data/Abu_Bakr_Ash-Shaatree_128kbps/audhubillah.mp3 (126,352 B, 7.9 s) |
| every other reciter (1, 2, 3, 5, 6, 9, 10, 12, 97, 161, 168) | **fixed fallback: Afasy's clip** | https://everyayah.com/data/Alafasy_128kbps/audhubillah.mp3 |

How the table was decided (everyayah has `audhubillah.mp3` in 21 of its 79 reciter folders, but folder presence is not
proof of whose voice it is):

- The 6.79 s clip is **Alafasy's** and is served as a copy under Alafasy, Shuraim (128 kbps), Muhammad Ayyoub, Hudhaify (32),
  Ghamadi, Menshawi, AbdulSamad and Ajamy (same duration / identical bytes at the same bitrate; Alafasy_64, Saood_64 and Ayyoub_64
  are byte-identical too). Checked by long-term spectrum against each folder's own recitation of the same reciter: the clip
  matches Alafasy's recitation at 0.952, more than any other folder's. So **Shuraim has no clip of his own** there and
  uses the fallback, as do AbdulBaset, Minshawi (Menshawi's file is the same copy), Ajamy, etc.
- Abu Bakr al-Shatri's clip is unique to his folder, matches his own recitation best (0.911) and has a consistent pitch
  (median 139 Hz vs 144-165 Hz recitation): used.
- Not used although unique files exist, because they could not be confirmed as that reciter's voice: **Hani ar-Rifai**
  (`Hani_Rifai_64kbps`, 3.3 s; its pitch is ~104 Hz against his 262-276 Hz recitation, so very likely another voice) and
  **Al-Husary** (`Husary_128kbps`, 5.3 s; spectrum match to his own recitation inconclusive). To switch one on after listening to it,
  add its id and folder to `TAAWWUDH_OWN` in `src/lib/intro.js`.
- 404 on everyayah (no clip at all): AbdulBaset (both styles), as-Sudais, Minshawi (Murattal/Mujawwad), Dussary, Al-Husary Muallim,
  Al-Husary Mujawwad, Al Tunaiji. Nothing similar exists on download.quranicaudio.com or audio.qurancdn.com.
- Caveat: the sound-alike checks are statistical (spectrum + pitch), not listening. Whether a given everyayah clip says exactly
  "أعوذ بالله من الشيطان الرجيم" was not verified by ear.
