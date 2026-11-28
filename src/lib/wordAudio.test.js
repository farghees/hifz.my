import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import fixture from './__fixtures__/wbw-audio-urls.json'
import { WBW_BASE, wordAudioPath, wordAudioPositions, wordAudioUrl } from './wordAudio.js'
import { splitQpc } from './qpc.js'
import { splitWords } from './text.js'

// The whole Quran from the shipped data files; the fixture holds the REAL `audio_url` quran.com's API returns for the words of
// some tricky verses (regenerate: `npm run verify-word-audio -- --fixture`, which also checks all 77,429 words against the API).
const verses = new Map()
for (let s = 1; s <= 114; s++) {
  for (const v of JSON.parse(readFileSync(new URL(`../../public/data/surah/${s}.json`, import.meta.url), 'utf8')).verses) verses.set(`${s}:${v.n}`, { s, ...v })
}

describe('wordAudioPath / wordAudioUrl', () => {
  it('zero-pads surah, ayah and word number to 3 digits', () => {
    expect(wordAudioPath(1, 1, 1)).toBe('wbw/001_001_001.mp3')
    expect(wordAudioPath(2, 255, 9)).toBe('wbw/002_255_009.mp3')
    expect(wordAudioPath(114, 6, 3)).toBe('wbw/114_006_003.mp3')
    expect(wordAudioPath(2, 282, 128)).toBe('wbw/002_282_128.mp3')
  })
  it('builds the audio.qurancdn.com URL', () => {
    expect(WBW_BASE).toBe('https://audio.qurancdn.com')
    expect(wordAudioUrl(1, 1, 1)).toBe('https://audio.qurancdn.com/wbw/001_001_001.mp3')
    expect(wordAudioUrl(67, 1, 2)).toBe('https://audio.qurancdn.com/wbw/067_001_002.mp3')
  })
  it('rejects values that cannot be part of a clip name', () => {
    for (const bad of [0, -1, 1.5, 1000, NaN, '1', null, undefined]) {
      expect(() => wordAudioPath(bad, 1, 1)).toThrow(RangeError)
      expect(() => wordAudioPath(1, bad, 1)).toThrow(RangeError)
      expect(() => wordAudioPath(1, 1, bad)).toThrow(RangeError)
    }
  })
})

describe('wordAudioPositions: quran.com numbers waqf / hizb signs too, so the clip number is not the word index', () => {
  it('equals the real audio_url of every word of the tricky verses (fixture from quran.com)', () => {
    for (const [key, urls] of Object.entries(fixture)) {
      const v = verses.get(key)
      const pos = wordAudioPositions(v.a, key)
      expect(pos, key).toHaveLength(urls.length)
      expect(pos.map((p) => wordAudioPath(v.s, v.n, p)).filter((_, i) => urls[i]), key).toEqual(urls.filter(Boolean))
    }
  })
  it('counts a waqf sign between words (2:7: the 7th word is clip 8) and the leading hizb sign (2:26: the 1st word is clip 2)', () => {
    expect(wordAudioPositions(verses.get('2:7').a, '2:7')).toEqual([1, 2, 3, 4, 5, 6, 8, 9, 10, 12, 13, 14])
    expect(wordAudioPositions(verses.get('2:26').a, '2:26').slice(0, 3)).toEqual([2, 3, 4])
  })
  it('gives two signs in a row ONE number (36:52 "ۜ ۗ"): the word after them is clip 8 although quran.com leaves its audio_url empty', () => {
    const pos = wordAudioPositions(verses.get('36:52').a, '36:52')
    expect(pos.slice(5, 8)).toEqual([6, 8, 9])
    expect(fixture['36:52'][6]).toBe('')
  })
  it('follows the explicit exception for 2:181 (the sign is numbered after the next word upstream)', () => {
    expect(wordAudioPositions(verses.get('2:181').a, '2:181')).toEqual(fixture['2:181'].map((u) => Number(/_(\d+)\.mp3$/.exec(u)[1])))
    expect(() => wordAudioPositions('بِسْمِ', '2:181')).toThrow(/no longer fits/)
  })
  it('keeps the word index for a verse without signs (Al-Fatihah, 67:1) and joins "بَعْدَ مَا" into one word', () => {
    expect(wordAudioPositions(verses.get('1:1').a, '1:1')).toEqual([1, 2, 3, 4])
    expect(wordAudioPositions(verses.get('67:1').a, '67:1')).toEqual(fixture['67:1'].map((_, i) => i + 1))
    expect(wordAudioPositions('فَمَنۢ بَدَّلَهُۥ بَعْدَ مَا سَمِعَهُۥ').slice(2)).toEqual([3, 4])
  })
  it('is strictly increasing with one position per word in every verse, in both fields (6236 verses)', () => {
    const wrong = []
    let gaps = 0
    for (const [key, v] of verses) {
      const pos = wordAudioPositions(v.a, key)
      if (pos.length !== splitWords(v.a, 'a').length || pos.length !== splitWords(splitQpc(v.q).body, 'q').length) wrong.push(`${key} count`)
      if (pos[0] < 1 || pos.some((p, i) => i > 0 && p <= pos[i - 1])) wrong.push(`${key} order`)
      if (pos.some((p, i) => p !== i + 1)) gaps++
    }
    expect(wrong).toEqual([])
    expect(gaps).toBeGreaterThan(2500) // counting words instead would play the wrong clip in these verses
  })
  it('never exceeds three digits (the longest verse, 2:282, has 128 words)', () => {
    expect(Math.max(...[...verses].map(([key, v]) => wordAudioPositions(v.a, key).at(-1)))).toBeLessThan(1000)
  })
})
