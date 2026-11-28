# Fonts

| Font | Used for | File | Licence |
|---|---|---|---|
| **KFGQPC HAFS Uthmanic Script** v18 (family `UthmanicHafs`) | Quran text (verses, mushaf, Bismillah), default ("Uthmani (quran.com)") | `public/fonts/UthmanicHafs1Ver18.woff2` | KFGQPC EULA (below) |
| Amiri Quran | Quran text, option ("Amiri"); always for other Arabic (surah names, cards) | `src/assets/fonts/amiri-quran-*.woff2` | SIL Open Font License (name table nameID 14: openfontlicense.org) |
| Figtree | UI text | `src/assets/fonts/figtree-*.woff2` | SIL Open Font License (nameID 14: openfontlicense.org) |

Amiri Quran and Figtree are fetched by `npm run fetch-fonts` (Google Fonts, self-hosted: no runtime request to Google).

## What quran.com uses (inspected live, 2026-11-28)

quran.com (Next.js, `quran.com-frontend-next`) has these Quran text styles; the setting is `quranFont`:

| quranFont | Font | API text field |
|---|---|---|
| `code_v2` (**the default**: `isUsingDefaultFont: true` in the server-rendered Redux state) | King Fahad Complex **QCF V2**: one glyph font per mushaf page, `/fonts/quran/hafs/v2/woff2/p{1..604}.woff2` (the page for 67:1 is `p562.woff2`, ~180 kB each, ~600 files) | `code_v2` per word (+ `v2_page`): private-use glyph codes, not Unicode text |
| `code_v1` | QCF V1, same idea | `code_v1` |
| `qpc_uthmani_hafs` ("Uthmani QPC Hafs") | **one** file: `UthmanicHafs1Ver18.woff2` (family `UthmanicHafs`) | `text_qpc_hafs` (real Unicode text) |
| `text_indopak` | IndoPak Nastaleeq | `text_indopak` |

The phone screenshot the user sent (67:1, "Page 562") is the **QCF V2** default: the word widths measured on the screenshot match
the V2 `p562` glyphs to three decimals (.122/.137/.102/.033/.159 vs .123/.137/.103/.033/.160) and differ from UthmanicHafs by
15-20 % per word. UthmanicHafs is the same Madani calligraphy family, set as ordinary text, and is the style quran.com
offers as one file. That is what this app ships. V2 would mean ~600 font files (~100 MB), Arabic that cannot be copied or
searched as text, and per-word glyph codes in the data; that is an architecture decision, not done here.

How quran.com draws the ayah-end number with `UthmanicHafs`: the font itself. Arabic-Indic digits (U+0660-0669) are
ornate medallion glyphs, consecutive digits merge into one wider medallion, and the API's `text_qpc_hafs` simply ends with
NBSP + the number (`قَدِيرٌ ١`). A leading `۝` would draw a second, empty medallion, so this app renders digits only
for this font (`src/lib/arabicText.js`). Amiri Quran does need `۝` + digits.

## Which text goes with which font

| Stored field | Meaning | Shown with | Also used for |
|---|---|---|---|
| `a` | `text_uthmani` | Amiri Quran | copy, excerpts, anything that leaves the app (plain Unicode that pastes anywhere) |
| `q` | `text_qpc_hafs`, stored verbatim | UthmanicHafs | display only. It uses font-specific encodings (e.g. U+0656 for the stacked tanween), so it is wrong in any other font |

`q` ends with a separator (NBSP; the API has a plain space at 2:72) and the Arabic-Indic verse number: `splitQpc()` in
`src/lib/qpc.js` splits that tail off, the words go to the word-highlight code and the number is drawn as the medallion.
`npm run verify-data` checks `a` and `q` against api.quran.com (`/quran/verses/uthmani`, `/quran/verses/qpc_hafs`) for all 6,236 verses.

## UthmanicHafs: provenance and licence

- Source: `https://quran.com/fonts/quran/hafs/uthmanic_hafs/UthmanicHafs1Ver18.woff2` (also served as `.ttf`); the font is
  from the King Fahd Glorious Quran Printing Complex (KFGQPC), `http://fonts.qurancomplex.gov.sa/`.
- sha256 `8c00e7a7d5f773bcfb1642fdcfba505dbd81975fef39f14718827a32d075020c` (87,760 bytes); name table: "KFGQPC HAFS
  Uthmanic Script Regular", "Version 0.18", build 2019. The `.ttf` it was converted from has sha256
  `a0636e68e375af9552470d67773936f54d536e6586ce2608311b2fe7f9cbec3a`.
- Shipped **byte-for-byte as received**: no subsetting, no re-encoding, no edits. Do not "optimise" this file.
- Licence (the EULA embedded in the font's own name table, nameID 13), key terms:
  > Permission is hereby granted, Free of Cost, to any person obtaining a copy of this Font accompanying this license, the
  > rights to Use, Copy, Distribute, subject to the following conditions:
  > 1. The Font Software cannot be Sold, Modified, Altered, Translated, Reverse Engineered, Decompiled, Disassembled,
  >    Reproduced or Attempted to discover the Source Code of this Font in no means.
  > 2. The Font Software is provided "AS IS" ...
  >
  > KFGQPC retains full title and ownership of this Typeface both as artwork and font software.
  
  So: free to use and distribute, unmodified, not for sale. This app is free, hosts the file unmodified and does not
  alter it. Caveat: the licence text is not fully consistent. Condition 1 also lists "Reproduced" among the forbidden acts, and
  the font's copyright line (nameID 0) says it "may not be reproduced, modified without the express written approval" of
  KFGQPC. Self-hosting here relies on the explicit "Use, Copy, Distribute" grant, which is the same basis quran.com serves
  the file on; it is not a legal opinion. If the owner of this site wants certainty, ask KFGQPC.
- The file is exactly the woff2 quran.com serves (fetched from quran.com, never re-encoded by us). Compared with the KFGQPC
  `.ttf` it was converted from (sha256 above), checked with fontTools: same glyph order (1,412), cmap, GSUB/GPOS/GDEF, hmtx,
  kern, name, OS/2 and every glyph's outline and hinting instructions. Container-level differences only: the `DSIG`
  signature table is dropped, `head.flags` bit 11 ("lossless modified") and `checkSumAdjustment` differ (WOFF2 rewrites them).
- Loading: `src/styles/quran-font.css` (`font-display: swap`) + one `<link rel=preload as=font>` in `index.html` with the
  identical URL, so the file is requested once. It is the only preloaded font.

## Glyph coverage (cmap check)

`python3 scripts/check-font-cmap.py` (needs fontTools) compares the font's cmap with every character the app renders in
the Quran text: all 6,236 `q` verses incl. tails, the ayah-end digits 1-286, the Bismillah, the settings sample, the NBSP
and the sajdah sign. (Surah names, cards and playlist rows are not set in this font: they stay in Amiri Quran, as quran.com
uses its own `surahnames` font for titles.) Result on v18: **0 missing glyphs** (608 cmap entries; 83 distinct
code points used by the verses). If a glyph is ever missing the CSS falls back per glyph to Amiri Quran.
