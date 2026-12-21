/**
 * Activated-effect enumeration (F1, ADR-029).
 *
 * Manual expiry by design: Salvage Union states real durations, but the app has
 * no play clock and inventing one would put wall-time into the data layer and
 * make a sheet's numbers change while nobody is looking. The table keeps time;
 * the app keeps state.
 */

import { describe, expect, test } from 'bun:test'
import { activatableEffects } from '../activatableEffects'

describe('activatableEffects', () => {
  test('finds an activated contribution on an installed module', () => {
    const found = activatableEffects({ systems: [], modules: ['hull-magnetiser'] }, undefined)
    expect(found.map(e => e.name)).toContain('Hull Magnetiser')
  })

  test('finds an activated contribution on a pilot ability', () => {
    const found = activatableEffects({ systems: [], modules: [] }, ['squeeze-it-in'])
    expect(found.map(e => e.name)).toContain('Squeeze it in')
  })

  test('ignores PERMANENT contributions — they need no switch', () => {
    // Beefcake and Heat Sink apply whenever held/installed.
    const found = activatableEffects({ systems: ['heat-sink'], modules: [] }, ['beefcake'])
    expect(found).toHaveLength(0)
  })

  test('de-duplicates by ref so two copies list one toggle', () => {
    const found = activatableEffects(
      { systems: [], modules: ['hull-magnetiser', 'hull-magnetiser'] },
      undefined
    )
    expect(found).toHaveLength(1)
  })

  test('summarises a fromStat amount without inventing a number', () => {
    const [effect] = activatableEffects({ systems: [], modules: ['hull-magnetiser'] }, undefined)
    expect(effect?.summary).toBe('Cargo Capacity by this Mech’s System Slots')
  })

  test('says its rule, what it changes and its cost (r6 A11)', () => {
    const [effect] = activatableEffects({ systems: [], modules: [] }, ['squeeze-it-in'])
    expect(effect?.rule).toStartWith('When activated')
    expect(effect?.summary).toBe('+4 Cargo Capacity')
    expect(effect?.cost).toBe('1 AP')
    expect(effect?.source).toBe('ability')
  })

  test('an empty loadout offers nothing to switch on', () => {
    expect(activatableEffects({ systems: [], modules: [] }, [])).toEqual([])
  })
})
