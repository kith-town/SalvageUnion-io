import { describe, expect, test } from 'bun:test'
import { SalvageUnionReference, toEntityModel } from 'salvageunion-reference'
import { factParts } from '../factParts'

const wordsOf = (name: string) => {
  const action = SalvageUnionReference.getByNameIn('actions', name)
  if (!action) throw new Error(`${name} fixture missing`)
  return factParts(toEntityModel(action))
}

describe("an action's line of facts", () => {
  test('is its damage, its range, how long it takes, then its traits', () => {
    const parts = wordsOf('Red Laser')
    expect(parts.slice(0, 3).map(part => part.text)).toEqual([
      'Damage 3 SP',
      'Close Range',
      'Turn action'
    ])
    const traits = parts.slice(3)
    expect(traits.length).toBeGreaterThan(0)
    expect(traits.every(part => part.tag)).toBe(true)
  })
})
