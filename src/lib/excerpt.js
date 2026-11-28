// Pure helpers for "Simpan petikan" (save an excerpt) and the /surah/:id/:from-:to deep link.
import { MAX_AYAH } from './playlistItems.js'

/** Validate the dialog inputs: 1 <= from <= to <= max. Returns { ok, from, to } or { ok:false, error }. */
export function validateExcerpt(fromRaw, toRaw, max = MAX_AYAH) {
  const num = (v) => (/^\s*\d+\s*$/.test(String(v)) ? Number(v) : NaN)
  const from = num(fromRaw)
  const to = num(toRaw)
  if (!Number.isInteger(from) || !Number.isInteger(to)) return { ok: false, error: `Masukkan nombor ayat sah (1–${max}).` }
  if (from < 1 || to > max) return { ok: false, error: `Nombor ayat mesti antara 1 dan ${max}.` }
  if (from > to) return { ok: false, error: '"Dari ayat" tidak boleh melebihi "Hingga ayat".' }
  return { ok: true, from, to }
}

/**
 * The :ayah URL segment: "255" or "285-286". Returns { from, to } or null.
 * The end is clamped to the surah; a reversed range collapses to its start.
 */
export function parseAyahParam(raw, max = MAX_AYAH) {
  const m = /^(\d{1,3})(?:-(\d{1,3}))?$/.exec(raw ?? '')
  if (!m) return null
  const from = Number(m[1])
  if (from < 1 || from > max) return null
  const to = m[2] == null ? from : Math.min(max, Math.max(from, Number(m[2])))
  return { from, to }
}

export const formatAyahRange = (from, to) => (from === to ? `${from}` : `${from}–${to}`)
/** URL segment for an ayah or range: "255" / "285-286". */
export const ayahParam = (from, to = from) => (from === to ? `${from}` : `${from}-${to}`)
