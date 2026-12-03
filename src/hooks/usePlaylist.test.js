import { describe, expect, it } from 'vitest'
import { playlistActions, playlistStore } from './usePlaylist.js'

describe('playlist actions wired straight to onClick', () => {
  // A React click event: carries a DOM-like target that points back at it (circular), exactly what broke JSON.stringify.
  const clickEvent = () => {
    const target = { tagName: 'BUTTON' }
    const ev = { type: 'click', target, nativeEvent: { target } }
    target.__reactFiber = { stateNode: target, event: ev }
    return ev
  }

  it('dismissStarter(event) stamps a real timestamp, so the list can still be saved and synced', () => {
    playlistStore.replace({})
    const before = Date.now()
    playlistActions.dismissStarter(clickEvent())
    const p = playlistStore.get()
    expect(p.starterDismissed).toBe(true)
    expect(typeof p.updatedAt).toBe('number')
    expect(p.updatedAt).toBeGreaterThanOrEqual(before)
    expect(() => JSON.stringify(p)).not.toThrow()
  })

  it('clear(event) stamps a real timestamp too', () => {
    playlistStore.replace({})
    playlistActions.toggle(36)
    playlistActions.clear(clickEvent())
    const p = playlistStore.get()
    expect(p.items).toEqual([])
    expect(Number.isFinite(p.updatedAt) && Number.isFinite(p.clearedAt)).toBe(true)
    expect(() => JSON.stringify(p)).not.toThrow()
  })
})
