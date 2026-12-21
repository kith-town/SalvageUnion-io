import { describe, expect, test } from 'bun:test'
import { parseUnit } from '../../ops/applyOp'
import { MechSchema } from '../mech'

const validMech = {
  id: 'mech-001',
  schemaVersion: 1 as const,
  name: 'Iron Lurker',
  chassisRef: 'iron-mongrel',
  systems: ['system-plasma-torch'],
  modules: ['module-reinforced-hull'],
  cargoLots: [],
  conditions: [],
  createdAt: '2026-05-18T00:00:00.000Z',
  updatedAt: '2026-05-18T00:00:00.000Z'
}

function omit<T extends object, K extends keyof T>(obj: T, key: K): Omit<T, K> {
  const copy = { ...obj }
  delete copy[key]
  return copy
}

describe('MechSchema', () => {
  test('happy path: parses a complete mech', () => {
    const result = MechSchema.parse(validMech)
    expect(result.id).toBe('mech-001')
    expect(result.chassisRef).toBe('iron-mongrel')
    expect(result.schemaVersion).toBe(1)
  })

  test('happy path: startingPatternRef is optional', () => {
    const result = MechSchema.parse({ ...validMech, startingPatternRef: 'rust-tide' })
    expect(result.startingPatternRef).toBe('rust-tide')
  })

  test('rejects missing required field: chassisRef', () => {
    expect(() => MechSchema.parse(omit(validMech, 'chassisRef'))).toThrow()
  })

  test('rejects missing required field: name', () => {
    expect(() => MechSchema.parse(omit(validMech, 'name'))).toThrow()
  })

  test('rejects empty name (min(1) constraint)', () => {
    expect(() => MechSchema.parse({ ...validMech, name: '' })).toThrow()
  })

  test('accepts non-empty name', () => {
    const result = MechSchema.parse({ ...validMech, name: 'Iron Lurker' })
    expect(result.name).toBe('Iron Lurker')
  })

  test('rejects invalid schemaVersion', () => {
    expect(() => MechSchema.parse({ ...validMech, schemaVersion: 0 })).toThrow()
  })

  test('rejects unknown fields (strict)', () => {
    expect(() => MechSchema.parse({ ...validMech, secretField: 'oops' })).toThrow()
  })

  test('a body saved with retired fields still parses, without them', () => {
    const old = {
      ...validMech,
      maxSpModifier: 2,
      currentTP: 1,
      lastHeatCheck: { heatCheckRoll: 3, outcome: 'safe' },
      lastCriticalDamage: { roll: 15 }
    }
    expect(() => MechSchema.parse(old)).toThrow()
    const parsed = parseUnit('mech', old)
    expect(parsed.success).toBe(true)
    expect(parsed.data).toEqual(MechSchema.parse(validMech))
  })
})
