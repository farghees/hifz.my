import { describe, expect, it } from 'vitest'
import { GUEST, PLAYLIST_OWNER_KEY, ownerFor, ownerMode, readOwner, writeOwner } from './owner.js'

const mem = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k), has: (k) => m.has(k) } }

describe('owner tag', () => {
  it('data without a tag (everything saved before tagging existed) is a guest copy: migration', () => {
    expect(readOwner(PLAYLIST_OWNER_KEY, mem())).toBe(GUEST)
  })
  it('stores the account sub (a plain string, never an object with an email) and reads it back', () => {
    const st = mem()
    writeOwner(PLAYLIST_OWNER_KEY, '1098765432101', st)
    expect(readOwner(PLAYLIST_OWNER_KEY, st)).toBe('1098765432101')
    expect(st.getItem(PLAYLIST_OWNER_KEY)).toBe('"1098765432101"')
  })
  it('writing "guest" removes the tag; junk values read as guest', () => {
    const st = mem()
    writeOwner(PLAYLIST_OWNER_KEY, 'abc', st)
    writeOwner(PLAYLIST_OWNER_KEY, GUEST, st)
    expect(st.has(PLAYLIST_OWNER_KEY)).toBe(false)
    st.setItem(PLAYLIST_OWNER_KEY, '{"x":1}')
    expect(readOwner(PLAYLIST_OWNER_KEY, st)).toBe(GUEST)
    st.setItem(PLAYLIST_OWNER_KEY, 'not json')
    expect(readOwner(PLAYLIST_OWNER_KEY, st)).toBe(GUEST)
  })
  it('ownerMode: same account, guest copy, another account', () => {
    expect(ownerMode('A', 'A')).toBe('same')
    expect(ownerMode(GUEST, 'A')).toBe('guest')
    expect(ownerMode('B', 'A')).toBe('other')
  })
  it('ownerFor binds a key and the signing-in sub', () => {
    const st = mem()
    const o = ownerFor('k', 'A', st)
    expect(o.sub).toBe('A')
    expect(o.read()).toBe(GUEST)
    o.write('A')
    expect(o.read()).toBe('A')
  })
})
