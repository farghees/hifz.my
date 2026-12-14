// Playing-verse tajweed card (build flag VITE_TAJWID_PREVIEW=1): pure logic. The card itself is components/reader/TajweedPreview.jsx.
import { decodeRanges, TAJWEED_GROUPS, TAJWEED_RULES } from './tajweed.js'

/**
 * Which verse number (in the playing surah) to show the rules of right now, or null: verse 1 during the Bismillah pre-roll
 * (`intro`), else the playing `ayah` for as long as it plays (null with no playing ayah: Ta'awwudh intro, nothing loaded).
 */
export function previewAyah({ intro, ayah }) {
  return intro === 'bismillah' ? 1 : ayah || null
}

/** Verse n of surah s in the loaded tajweed `rows` (Map surah -> [[a, q], ...]): { s, n, flat }, or null when that data is not loaded. */
export function currentVerse(rows, s, n) {
  const flat = rows.get(s)?.[n - 1]
  return flat ? { s, n, flat } : null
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
