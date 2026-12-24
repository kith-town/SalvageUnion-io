import { describe, expect, test } from 'bun:test'
import { fontSize } from '../../../design/tokens'
import { sideNameSize } from '../sideNameSize'

/** The rung a long word falls to, out of `min(var(--su-page-name), …rem)`. */
const rem = (size: string | undefined) => Number(size?.match(/, ([\d.]+)rem\)$/)?.[1])

describe('the size of a name on the side half', () => {
  test('every name is the page’s one size, however many words it has', () => {
    expect(sideNameSize('Bonesaw')).toBeUndefined()
    expect(sideNameSize('The Long Haul Across the Glass Wastes')).toBeUndefined()
    expect(sideNameSize('Bonesaw-the-Unbreakable-One')).toBeUndefined()
  })

  test.each(['Nanite Reconstruction', 'Counterinsurgency', 'Photosensitivities'])(
    'a word too long for that size is drawn whole: %s fits the half',
    name => {
      const longest = Math.max(...name.split(' ').map(word => word.length))
      expect(rem(sideNameSize(name)) * 0.58 * longest).toBeLessThanOrEqual(20)
    }
  )

  test('a run too long for any size stops at the title size', () => {
    expect(rem(sideNameSize('x'.repeat(80)))).toBe(Number.parseFloat(fontSize.title))
  })
})
