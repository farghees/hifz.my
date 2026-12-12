// "Next verse" tajweed preview (build flag VITE_TAJWID_PREVIEW=1): pure logic. The card itself is components/reader/TajweedPreview.jsx.
import { decodeRanges, TAJWEED_GROUPS, TAJWEED_RULES } from './tajweed.js'

export const PREVIEW_LEAD_MS = 3000 // show the NEXT verse's rules during the last 3 s of the playing verse...
export const PREVIEW_LINGER_MS = 3000 // ...and keep them up until 3 s into that verse

/**
 * Which verse number (in the playing surah) to preview right now, or null.
 *  - `intro`: the Bismillah pre-roll runs, so verse 1 is coming
 *  - else the playing `ayah` occupying [fromMs, toMs] of the chapter audio at `tMs`: its last LEAD ms -> the next ayah;
 *    otherwise its first LINGER ms -> itself (that is where verse 1 is previewed when no pre-roll played, and where the card
 *    for the verse that just started lingers). The upcoming verse wins on a short verse where both windows overlap.
 * The result may be past the surah's last verse: see nextVerse().
 */
export function previewAyah({ intro, ayah, tMs, fromMs, toMs }) {
  if (intro === 'bismillah') return 1
  if (!ayah) return null
  if (toMs - tMs <= PREVIEW_LEAD_MS) return ayah + 1
  return tMs - fromMs < PREVIEW_LINGER_MS ? ayah : null
}

/**
 * Where verse n of surah s lives in the loaded tajweed `rows` (Map surah -> [[a, q], ...]): { s, n } and its ranges, or null
 * when that data is not loaded (a verse past the end of the surah is verse 1 of the next surah, only if that one is loaded too).
 */
export function nextVerse(rows, s, n) {
  const own = rows.get(s)
  if (!own) return null
  const [vs, vn] = n <= own.length ? [s, n] : [s + 1, 1]
  const flat = rows.get(vs)?.[vn - 1]
  return flat ? { s: vs, n: vn, flat } : null
}

/**
 * Rules present in one verse's encoded ranges (`flat`, see decodeRanges) as [{ code, key, count }] in legend order
 * (group, then rule code); [] when the verse has no coloured rule.
 */
export function countRules(flat = []) {
  const counts = new Map()
  for (const [, , code] of decodeRanges(flat)) counts.set(code, (counts.get(code) ?? 0) + 1)
  const groupOf = (code) => TAJWEED_GROUPS.indexOf(TAJWEED_RULES[code].group)
  return [...counts]
    .filter(([code]) => TAJWEED_RULES[code])
    .sort(([a], [b]) => groupOf(a) - groupOf(b) || a - b)
    .map(([code, count]) => ({ code, key: TAJWEED_RULES[code].key, count }))
}
