# Audio notes

All audio streams straight from the sources (never proxied): chapter files from `download.quranicaudio.com` (URLs from the
QDC API, `api.qurancdn.com/api/qdc/audio`). One `<audio>` element plays the chapter file; a second one plays short intro
clips (below) and hands over to the first.

## Bismillah before a surah

The QDC chapter files omit the Bismillah for most reciters (verse 1 starts at ~0 ms, e.g. Shuraim 67:1 first word at 41 ms,
Afasy at 0 ms). So before a surah is played from ayah 1 the player recites the SAME reciter's Bismillah, cut from their
chapter-1 file (the 1:1 window of `verse_timings`, ending at the last word of 1:1 + 200 ms, never into 1:2), then the surah's
own file takes over (it is loaded and seeked to ayah 1 while the clip plays; one `play()` call at the hand-over).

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
