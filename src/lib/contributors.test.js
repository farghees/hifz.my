import { describe, expect, it } from 'vitest'
import { SPECIAL_CONTRIBUTORS } from './contributors.js'

describe('SPECIAL_CONTRIBUTORS', () => {
  it('lists the five names, exactly as given and in order', () => {
    expect(SPECIAL_CONTRIBUTORS).toEqual([
      'Hasnah binti Ibrahim',
      'Mohd Fadzullah bin Mohd Mokhtar',
      'Nurulhida binti Kamaruddin',
      'Nurul Addeena Suffia binti Faris Iskandar',
      'Muhammad Faris Danial bin Faris Iskandar',
    ])
  })
})
