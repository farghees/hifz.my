// Playlist items. Two kinds:
//   { id: 's18',        kind: 'surah', surah: 18 }
//   { id: 'r2:285-286', kind: 'range', surah: 2, from: 285, to: 286 }
// The id is derived from the content (never stored authoritatively), so it is stable across
// reloads/devices, de-duplicates the same range, and a merge of two documents is well defined.
// Pure module: no React, no storage.
export const MAX_SURAH = 114
export const MAX_AYAH = 286 // Al-Baqarah, the longest surah

export const surahItem = (surah) => ({ id: `s${surah}`, kind: 'surah', surah })
export const rangeItem = (surah, from, to = from) => ({ id: `r${surah}:${from}-${to}`, kind: 'range', surah, from, to })
export const isRange = (item) => item?.kind === 'range'

const isInt = (v, min, max) => Number.isInteger(v) && v >= min && v <= max

/** Repair one stored item. A bare number is the v1 format (a whole surah). Returns null for junk. */
export function sanitizeItem(raw) {
  if (isInt(raw, 1, MAX_SURAH)) return surahItem(raw)
  if (!raw || typeof raw !== 'object' || !isInt(raw.surah, 1, MAX_SURAH)) return null
  if (raw.kind === 'range') {
    return isInt(raw.from, 1, MAX_AYAH) && isInt(raw.to, raw.from, MAX_AYAH) ? rangeItem(raw.surah, raw.from, raw.to) : null
  }
  return raw.kind === 'surah' || raw.kind === undefined ? surahItem(raw.surah) : null
}

/** "verse 255" / "verses 285–286" in the language of `t` (an i18n translator). */
export const rangeText = (from, to, t) => (from === to ? t('range.one', { n: from }) : t('range.many', { from, to }))
const nums = (from, to) => (from === to ? `${from}` : `${from}–${to}`)

/** "Al-Baqarah" or "Al-Baqarah · verses 285–286" (list rows, aria-labels). */
export const itemTitle = (item, name, t) => (isRange(item) ? `${name} · ${rangeText(item.from, item.to, t)}` : name)
/** "Al-Baqarah" or "Al-Baqarah 285–286" (status line, lock-screen title). */
export const itemShort = (item, name) => (isRange(item) ? `${name} ${nums(item.from, item.to)}` : name)

/** Does this item play the given ayah? */
export const itemCovers = (item, surah, ayah) => item.surah === surah && (!isRange(item) || (ayah >= item.from && ayah <= item.to))

/** Duration (ms) of ayat from..to from the chapter's verse timings, or null when unknown. */
export function rangeDurationMs(timings, from, to) {
  const a = timings.find((t) => t.ayah === from)
  const b = timings.find((t) => t.ayah === to)
  return a && b && b.to >= a.from ? b.to - a.from : null
}
