import { describe, expect, test } from 'bun:test'
import { fontSize } from '../../../design/tokens'
import { sideNameSize } from '../sideNameSize'

const rem = (size: string | undefined) => (size ? Number.parseFloat(size) : 4)

describe('the size of a name on the side half', () => {
  test('a short name keeps the band’s own size, a longer one steps down', () => {
    expect(sideNameSize('Bonesaw')).toBeUndefined()
    expect(sideNameSize('The Glass Road')).toBe(fontSize.hero)
    expect(sideNameSize('The Long Haul Across the Glass Wastes')).toBe(fontSize.displayLg)
  })

  test.each(['Wastelands', 'Moonbreak', 'Counterinsurgency', 'Counterrevolutionaries'])(
    'no word breaks: %s fits the half',
    name => {
      expect(rem(sideNameSize(name)) * 0.58 * name.length).toBeLessThanOrEqual(20)
    }
  )

  test('a run too long for any size stops at the title size, and a hyphen parts a word', () => {
    expect(rem(sideNameSize('x'.repeat(80)))).toBe(Number.parseFloat(fontSize.title))
    expect(sideNameSize('Bonesaw-the-Unbreakable-One')).toBe(fontSize.hero)
  })
})
