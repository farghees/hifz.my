import { describe, expect, it, vi } from 'vitest'
import { IDLE, createWordPlayer } from './wordPlayer.js'

function fakeAudio() {
  const a = { src: '', paused: true, plays: 0, rejectNext: false, onended: null, onerror: null }
  a.pause = vi.fn(() => { a.paused = true })
  a.play = vi.fn(async () => { a.plays++; if (a.rejectNext) { a.rejectNext = false; throw new Error('NotAllowedError') } a.paused = false })
  return a
}

describe('wordPlayer', () => {
  it('creates the <audio> on the first play only, and reuses it', async () => {
    const created = []
    const p = createWordPlayer({ createAudio: () => { const a = fakeAudio(); created.push(a); return a } })
    expect(created).toHaveLength(0)
    await p.play({ s: 1, n: 1, w: 1, url: 'u1' })
    await p.play({ s: 1, n: 1, w: 2, url: 'u2' })
    expect(created).toHaveLength(1)
    expect(created[0].src).toBe('u2')
  })

  it('publishes the sounding word to subscribers and returns to IDLE when the clip ends', async () => {
    let a
    const p = createWordPlayer({ createAudio: () => (a = fakeAudio()) })
    const seen = []
    p.subscribe(() => seen.push(p.get()))
    const onEnd = vi.fn()
    await p.play({ s: 67, n: 1, w: 2, url: 'x', onEnd })
    expect(p.get()).toEqual({ s: 67, n: 1, w: 2 })
    expect(p.isActive()).toBe(true)
    a.onended()
    expect(p.get()).toBe(IDLE)
    expect(onEnd).toHaveBeenCalledWith(true)
    expect(seen.map((x) => x.w)).toEqual([2, 0])
  })

  it('a second tap replaces the first: the first onEnd is never called, only the last clip ends the chain', async () => {
    let a
    const p = createWordPlayer({ createAudio: () => (a = fakeAudio()) })
    const first = vi.fn()
    const second = vi.fn()
    await p.play({ s: 1, n: 1, w: 1, url: 'a', onEnd: first })
    await p.play({ s: 1, n: 1, w: 3, url: 'b', onEnd: second })
    expect(p.get().w).toBe(3)
    a.onended()
    expect(first).not.toHaveBeenCalled()
    expect(second).toHaveBeenCalledWith(true)
  })

  it('reports a clip that cannot load or play (offline, autoplay blocked) and clears the sounding word', async () => {
    let a
    const p = createWordPlayer({ createAudio: () => (a = fakeAudio()) })
    const onEnd = vi.fn()
    await p.play({ s: 1, n: 1, w: 1, url: 'a', onEnd })
    a.onerror()
    expect(onEnd).toHaveBeenCalledWith(false)
    expect(p.get()).toBe(IDLE)
    const blocked = vi.fn()
    a.rejectNext = true
    await p.play({ s: 1, n: 1, w: 2, url: 'b', onEnd: blocked })
    expect(blocked).toHaveBeenCalledWith(false)
    expect(p.get()).toBe(IDLE)
  })

  it('stop() silences the clip, clears the word and drops the pending onEnd', async () => {
    let a
    const p = createWordPlayer({ createAudio: () => (a = fakeAudio()) })
    const onEnd = vi.fn()
    await p.play({ s: 1, n: 1, w: 1, url: 'a', onEnd })
    p.stop()
    expect(a.pause).toHaveBeenCalled()
    expect(p.get()).toBe(IDLE)
    expect(a.onended).toBeNull()
    expect(onEnd).not.toHaveBeenCalled()
    p.stop() // idempotent, also before any audio exists
    expect(createWordPlayer({ createAudio: fakeAudio }).stop()).toBeUndefined()
  })

  it('does not notify when nothing changed', () => {
    const p = createWordPlayer({ createAudio: fakeAudio })
    const f = vi.fn()
    p.subscribe(f)
    p.stop()
    expect(f).not.toHaveBeenCalled()
  })
})
