/**
 * The Opposition's rules (Core Book p.268): what an NPC tracks, when it is
 * down, and the Morale roll. Real reference data, so the table is the book's.
 */

import { describe, expect, test } from 'bun:test'
import { SalvageUnionReference } from 'salvageunion-reference'
import { trackOf } from '../opposition'

describe('trackOf', () => {
  test('a vehicle tracks SP', () => {
    const vehicle = SalvageUnionReference.Vehicles.all()[0]
    if (vehicle === undefined) throw new Error('no vehicles in the reference')
    expect(trackOf(vehicle).statKind).toBe('sp')
  })

  test('a squad tracks HP', () => {
    const squad = SalvageUnionReference.Squads.all()[0]
    if (squad === undefined) throw new Error('no squads in the reference')
    const track = trackOf(squad)
    expect(track.statKind).toBe('hp')
    expect(track.maxHp).toBeGreaterThan(0)
  })
})

describe('importantTrackOf (Workshop Manual p.255)', () => {
  test('a chassis drawn with a loadout tracks what a mech of that pattern would (Composite Armour)', () => {
    const chassis = SalvageUnionReference.Chassis.getByName('Mule')
    if (!chassis) throw new Error('expected the Mule')
    const bare = trackOf(chassis).maxHp
    expect(trackOf(chassis, { systems: [{ name: 'Composite Armour' }] }).maxHp).toBe(bare + 5)
  })
})
