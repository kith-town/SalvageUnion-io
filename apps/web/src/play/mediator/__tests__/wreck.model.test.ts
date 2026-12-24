/** A downed Opposition's wreck (Core Book pp.246, 248): what `wreckOf` says it leaves. */

import { describe, expect, test } from 'bun:test'
import { SalvageUnionReference } from 'salvageunion-reference'
import { newTrayNpc, readTrayNpc } from '../opposition.model'
import { wreckOf } from '../wreck.model'

const NOW = '2026-10-24T00:00:00.000Z'

function downedHauler() {
  const mule = SalvageUnionReference.Chassis.getByName('Mule')
  const hauler = mule?.patterns?.find(p => p.name === 'Hauler')
  if (mule === undefined || hauler === undefined) throw new Error('no Mule Hauler')
  const body = { ...newTrayNpc('chassis', mule, [], NOW, { pattern: hauler }), currentHp: 0 }
  return readTrayNpc({ _id: 'n1', body })
}

describe('wreckOf', () => {
  test('a downed Mech leaves its Chassis and the parts its pattern mounts', () => {
    const wreck = wreckOf(downedHauler())
    if (wreck?.kind !== 'mech') throw new Error('expected a mech wreck')
    expect(wreck.parts[0]).toMatchObject({ kind: 'chassis', name: 'Mule', techLevel: 1 })
    expect(wreck.parts.length).toBeGreaterThan(1)
    expect(wreck.parts.slice(1).every(p => p.kind !== 'chassis')).toBe(true)
  })

  test('a Vehicle is scrapped for its Salvage Value; a squad leaves nothing', () => {
    const vehicle = SalvageUnionReference.Vehicles.all()[0]
    const squad = SalvageUnionReference.Squads.all()[0]
    if (vehicle === undefined || squad === undefined) throw new Error('no reference')
    expect(
      wreckOf(readTrayNpc({ _id: 'v', body: newTrayNpc('vehicles', vehicle, [], NOW) }))
    ).toEqual({
      kind: 'scrap',
      techLevel: vehicle.techLevel as number,
      salvageValue: vehicle.salvageValue as number
    })
    expect(
      wreckOf(readTrayNpc({ _id: 's', body: newTrayNpc('squads', squad, [], NOW) }))
    ).toBeNull()
  })

  test('a Vehicle off the scrap tiers, or worth nothing, and an NPC with no record leave nothing', () => {
    const vehicle = SalvageUnionReference.Vehicles.all()[0]
    if (vehicle === undefined) throw new Error('no reference')
    const npc = readTrayNpc({ _id: 'v', body: newTrayNpc('vehicles', vehicle, [], NOW) })
    const withEntity = (over: Record<string, unknown>) => ({
      ...npc,
      entity: { ...npc.entity, ...over } as typeof npc.entity
    })
    expect(wreckOf(withEntity({ techLevel: 7 }))).toBeNull()
    expect(wreckOf(withEntity({ salvageValue: 0 }))).toBeNull()
    expect(wreckOf({ ...npc, entity: null })).toBeNull()
  })
})
