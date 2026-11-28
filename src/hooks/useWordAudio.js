import { useCallback, useEffect, useRef } from 'react'
import { wordAudioPositions, wordAudioUrl } from '../lib/wordAudio.js'
import { wordPlayer } from '../lib/wordPlayer.js'
import { useToast } from '../components/Toast.jsx'
import { usePlayer } from './usePlayer.jsx'

const positionCache = new Map() // "s:n" -> wbw numbers of the verse's words

/**
 * Tap-to-hear. play(s, n, w, arabic): plays word w (1-based index in the verse's displayed words) of verse s:n.
 * Interaction with the recitation: a word never plays on top of it. If the recitation is playing it is paused for the word and
 * resumed when the word (or the last of several quick taps) has finished; if it was paused / stopped it stays so.
 * Pressing play on the recitation while a word is sounding cuts the word and keeps the recitation going.
 * `arabic` is the verse's text_uthmani (`a`): the wbw numbering is derived from it (lib/wordAudio.js), whichever font is shown.
 */
export function useWordAudio() {
  const { ui, toggle } = usePlayer()
  const toast = useToast()
  const uiRef = useRef(ui)
  uiRef.current = ui
  const toggleRef = useRef(toggle)
  toggleRef.current = toggle
  const resumeRef = useRef(false) // we paused the recitation for a word and owe it a resume

  const resume = useCallback(() => {
    if (!resumeRef.current) return
    resumeRef.current = false
    if (!uiRef.current.playing) toggleRef.current()
  }, [])

  const play = useCallback((s, n, w, arabic) => {
    const key = `${s}:${n}`
    let positions = positionCache.get(key)
    if (!positions) { positions = wordAudioPositions(arabic, key); positionCache.set(key, positions) }
    const position = positions[w - 1]
    if (!position) return
    if (uiRef.current.playing && !resumeRef.current) { resumeRef.current = true; toggleRef.current() }
    wordPlayer.play({
      s, n, w, url: wordAudioUrl(s, n, position),
      onEnd: (ok) => { if (!ok) toast('Audio perkataan tidak dapat dimainkan'); resume() },
    })
  }, [toast, resume])

  // the reciter's play button pressed while a word sounds: the recitation wins
  useEffect(() => {
    if (ui.playing && wordPlayer.isActive()) { resumeRef.current = false; wordPlayer.stop() }
  }, [ui.playing])

  // leaving the page: silence the word, give the recitation back
  useEffect(() => () => { wordPlayer.stop(); resume() }, [resume])

  return play
}
