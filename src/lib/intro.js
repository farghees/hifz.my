// Which intro clip (if any) plays before the chapter audio, and where a Ta'awwudh clip comes from.
// Pure; the playback wiring is in hooks/usePlayer.jsx. See AUDIO.md for the research behind the clip table.
import { wantsBismillah } from './bismillah.js'

/**
 * 'bismillah' | 'taawwudh' | null for one start of playback.
 *  - a playlist EXCERPT that starts after ayah 1 gets the Ta'awwudh (and no Bismillah: the usual practice mid-surah)
 *  - anything starting at ayah 1 (a surah, an excerpt from ayah 1) gets the Bismillah rule (lib/bismillah.js)
 *  - never when starting paused, nor for a jump into the middle of a surah outside the playlist excerpt start
 * `excerpt` = this start is the beginning of a playlist range item; `bismillah:false` = an internal restart
 * (repeat-this-ayah, qari switch) that must not re-recite anything.
 */
export function planIntro({ bismillahOn, taawwudhOn, chapter, ayah, play = true, excerpt = false, bismillah = true }) {
  if (!play || !bismillah) return null
  if (excerpt && ayah > 1) return taawwudhOn ? 'taawwudh' : null
  return wantsBismillah({ enabled: bismillahOn, chapter, ayah, play }) ? 'bismillah' : null
}

// ---- Ta'awwudh audio: real recordings from everyayah.com (https://everyayah.com/data/<folder>/audhubillah.mp3),
// streamed directly by a plain <audio> element (CORS-open, audio/mpeg). QDC has none. Never synthesised.
const EVERYAYAH = 'https://everyayah.com/data'
const clipUrl = (folder) => `${EVERYAYAH}/${folder}/audhubillah.mp3`

/**
 * Folder of the reciter's OWN clip, by QDC reciter id. Only where the clip was checked to be that reciter's voice
 * (everyayah serves a copy of Alafasy's clip under many other reciters' folders, e.g. Shuraim, so folder presence alone is
 * not proof): Afasy (7, 173) and Abu Bakr al-Shatri (4). Everyone else uses the fixed fallback below.
 */
export const TAAWWUDH_OWN = { 7: 'Alafasy_128kbps', 173: 'Alafasy_128kbps', 4: 'Abu_Bakr_Ash-Shaatree_128kbps' }
export const TAAWWUDH_FALLBACK = 'Alafasy_128kbps'

/** { url, own } for a QDC reciter id; `own` false means the fixed Afasy fallback. */
export function taawwudhClip(reciterId) {
  const folder = TAAWWUDH_OWN[reciterId]
  return { url: clipUrl(folder ?? TAAWWUDH_FALLBACK), own: folder !== undefined }
}
