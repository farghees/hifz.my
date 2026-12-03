import { describe, expect, it } from 'vitest'
import { STARTER } from '../lib/playlistLogic.js'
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

describe('addStarter', () => {
  it('puts the starter, in order, on an empty list, as an ordinary edit (a real timestamp, no clearedAt)', () => {
    playlistStore.replace({})
    playlistActions.addStarter()
    const p = playlistStore.get()
    expect(p.items).toEqual(STARTER)
    expect(p.updatedAt).toBeGreaterThan(0)
    expect(p.clearedAt).toBe(0)
  })
  it('never touches a list that already has items (no duplicates, nothing revived), even when called twice', () => {
    playlistStore.replace({})
    playlistActions.toggle(1)
    const before = playlistStore.get()
    playlistActions.addStarter()
    expect(playlistStore.get()).toBe(before)
    playlistStore.replace({})
    playlistActions.addStarter()
    const once = playlistStore.get()
    playlistActions.addStarter()
    expect(playlistStore.get()).toBe(once)
  })
  it('a click event passed through is ignored', () => {
    playlistStore.replace({})
    playlistActions.addStarter({ type: 'click' })
    expect(playlistStore.get().items).toHaveLength(STARTER.length)
  })
})
