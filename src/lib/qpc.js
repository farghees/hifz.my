// Helpers for `q` = text_qpc_hafs, the verse text meant for the KFGQPC UthmanicHafs font (what quran.com renders in
// its "Uthmani QPC Hafs" style). The API ends every verse with a separator (NBSP; a plain space at 2:72) + the
// Arabic-Indic verse number: the font draws those digits as the ornate ayah-end medallion.
const END_TAIL = /[  ]([٠-٩]+)$/

/** Split q into its words-only `body` and the trailing medallion digits `num` ('' when absent). */
export function splitQpc(q = '') {
  const m = END_TAIL.exec(q)
  return m ? { body: q.slice(0, m.index), num: m[1] } : { body: q, num: '' }
}
