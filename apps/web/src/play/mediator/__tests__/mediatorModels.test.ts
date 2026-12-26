/** An encounter's opposition as it is built. */

import { describe, expect, test } from 'bun:test'
import { instanceName } from 'game-domain/games/encounters'
import { SalvageUnionReference } from 'salvageunion-reference'
import { newTrayNpc, readTrayNpc } from '../opposition.model'

describe('the Opposition tray', () => {
  const NOW = '2026-10-09T12:00:00.000Z'
  const squad = SalvageUnionReference.Squads.all()[0]

  test('a new instance starts at full HP, by slug, with a numbered name when it repeats one', () => {
    if (squad === undefined) throw new Error('no squads in the reference')
    const body = newTrayNpc('squads', squad, [squad.name], NOW)
    expect(body).toMatchObject({
      refSchema: 'squads',
      name: `${squad.name} 2`,
      statKind: 'hp',
      conditions: []
    })
    expect(body.currentHp).toBe(body.maxHp)
    expect(body.maxHp).toBeGreaterThan(0)
    // The stored slug resolves back to the entity it came from.
    expect(readTrayNpc({ _id: 'n1', body }).entity?.name).toBe(squad.name)
  })

  test('a row drawn before the Hill Worm became a pattern resolves to Typhon’s pattern', () => {
    const npc = readTrayNpc({
      _id: 'n1',
      body: {
        refSchema: 'bio-titans',
        refSlug: 'hill-worm-pattern-typhon',
        name: 'Hill Worm Pattern Typhon',
        currentHp: 40,
        maxHp: 67,
        statKind: 'sp'
      }
    })
    expect(npc.entity?.name).toBe('Typhon')
    expect(npc.pattern?.name).toBe('Hill Worm')
    // The row's own name is untouched.
    expect(npc).toMatchObject({ name: 'Hill Worm Pattern Typhon' })
  })

  test('a mech drawn as a pattern keeps its chassis SP and reads back as that pattern', () => {
    const mule = SalvageUnionReference.Chassis.getByName('Mule')
    const hauler = mule?.patterns?.find(p => p.name === 'Hauler')
    if (mule === undefined || hauler === undefined)
      throw new Error('no Mule Hauler in the reference')
    const body = newTrayNpc('chassis', mule, [], NOW, { pattern: hauler })
    expect(body).toMatchObject({
      refSchema: 'chassis',
      refSlug: 'mule',
      refPattern: 'hauler',
      // The chassis first, so the field names the Mech that was picked (r4 D5).
      name: 'Mule · Hauler',
      maxHp: mule.structurePoints,
      statKind: 'sp'
    })
    const npc = readTrayNpc({ _id: 'n1', body })
    expect(npc.entity?.name).toBe('Mule')
    expect(npc.pattern?.name).toBe('Hauler')
    // The bare chassis carries no pattern.
    const bare = readTrayNpc({ _id: 'n2', body: newTrayNpc('chassis', mule, [], NOW) })
    expect(bare).toMatchObject({ name: 'Mule', pattern: null })
  })

  test('a name the Mediator typed wins, trimmed and numbered like any other', () => {
    if (squad === undefined) throw new Error('no squads in the reference')
    const named = newTrayNpc('squads', squad, ['Red Leader'], NOW, { name: '  Red Leader ' })
    expect(named.name).toBe('Red Leader 2')
    expect(newTrayNpc('squads', squad, [], NOW, { name: '   ' }).name).toBe(squad.name)
  })

  test('numbered names skip the ones taken', () => {
    expect(instanceName('Raider Band', [])).toBe('Raider Band')
    expect(instanceName('Raider Band', ['Raider Band', 'Raider Band 2'])).toBe('Raider Band 3')
  })

  test('a named pattern on any other host keeps the pattern’s own name', () => {
    const typhon = SalvageUnionReference.BioTitans.all().find(t => (t.patterns?.length ?? 0) > 0)
    const pattern = typhon?.patterns?.[0]
    if (typhon === undefined || pattern === undefined) return
    expect(newTrayNpc('bio-titans', typhon, [], NOW, { pattern }).name).toBe(pattern.name)
  })

  test('a row from before the tray took instances reads by its name', () => {
    const legacy = readTrayNpc({ _id: 'n2', body: { name: 'Scrap Hound' } })
    expect(legacy).toMatchObject({
      name: 'Scrap Hound',
      entity: null,
      pattern: null
    })
  })
})
