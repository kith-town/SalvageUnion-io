import { describe, expect, test } from 'bun:test'
import { SalvageUnionReference, toEntityModel } from 'salvageunion-reference'
import { actionFacts } from '../factParts'

const factsOf = (name: string) => {
  const action = SalvageUnionReference.getByNameIn('actions', name)
  if (!action) throw new Error(`${name} fixture missing`)
  return actionFacts(toEntityModel(action))
}

describe('an action on its own card', () => {
  test('leads with its damage, then range, then how long it takes; its traits are apart', () => {
    const { damage, facts, traits } = factsOf('Red Laser')
    expect(damage).toBe('Damage 3 SP')
    expect(facts.map(fact => fact.text)[0]).toMatch(/ Range$/)
    expect(facts.some(fact => /[Dd]amage/.test(fact.text))).toBe(false)
    expect(traits.length).toBeGreaterThan(0)
  })
})
