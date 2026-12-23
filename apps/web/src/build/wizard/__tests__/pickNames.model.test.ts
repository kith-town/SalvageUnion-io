import { describe, expect, test } from 'bun:test'
import { pickNames, pickWords } from '../pickNames.model'

describe('what a step holds, in the side half', () => {
  test('picked items are counted', () => {
    expect(pickNames(['Rigging Arm', 'Mini Mortar', undefined, 'Mini Mortar'])).toBe(
      'Rigging Arm, Mini Mortar ×2'
    )
    expect(pickNames([undefined])).toBeUndefined()
  })

  test("a player's own words are not: a callsign that is also the name is said twice", () => {
    expect(pickWords(['Ace', 'Ace'])).toBe('Ace, Ace')
    expect(pickWords([' ', ''])).toBeUndefined()
  })

  test('a long note is cut short', () => {
    expect(pickWords(['Rattletrap', 'rust '.repeat(100)])).toHaveLength(61)
  })
})
