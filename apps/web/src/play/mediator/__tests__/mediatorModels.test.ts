/** A sent proposal's values and words, and an encounter's opposition as it is built. */

import { describe, expect, test } from 'bun:test'
import { instanceName } from 'game-domain/games/encounters'
import {
  clampProposalValue,
  fieldLabel,
  normalizeReason,
  PROPOSAL_FIELDS
} from 'game-domain/games/proposals'
import { SalvageUnionReference } from 'salvageunion-reference'
import { newTrayNpc, readTrayNpc } from '../opposition.model'
import type { SentProposal } from '../proposalLine.model'
import { proposalLine } from '../proposalLine.model'

describe('proposal values', () => {
  test('a value is a whole number from 0 to the field’s maximum', () => {
    expect(clampProposalValue('4', 9)).toBe(4)
    expect(clampProposalValue('12', 9)).toBe(9)
    expect(clampProposalValue('-3', 9)).toBe(0)
    expect(clampProposalValue('4.6', null)).toBe(5)
    expect(clampProposalValue('', 9)).toBeNull()
    expect(clampProposalValue('six', 9)).toBeNull()
  })

  test('a reason is trimmed, blank is none, and too long is refused rather than cut', () => {
    expect(normalizeReason('  Shrapnel ')).toBe('Shrapnel')
    expect(normalizeReason('   ')).toBeUndefined()
    expect(() => normalizeReason('x'.repeat(141))).toThrow(/140/)
  })

  test('fields read as the sheet labels them', () => {
    expect(fieldLabel('currentHP')).toBe('HP')
    expect(fieldLabel('currentHeat')).toBe('Heat')
    expect(fieldLabel('currentEP')).toBe('EP')
  })

  test('a Mech can be proposed EP as well as SP and Heat (r4 D2)', () => {
    expect(PROPOSAL_FIELDS.mech.map(f => f.label)).toEqual(['SP', 'EP', 'Heat'])
  })
})

describe('a sent proposal', () => {
  const row: SentProposal = {
    _id: 'c1' as SentProposal['_id'],
    entityId: 'judge',
    entityType: 'pilot',
    targetName: 'Judge',
    field: 'currentHP',
    after: 4,
    reason: 'Ejection burn',
    state: 'proposed',
    ts: 0,
    mine: true,
    actorName: null
  }

  test('names the target, the field, the value asked for and why — and no before', () => {
    expect(proposalLine(row)).toBe('Judge · HP → 4 · “Ejection burn”')
  })

  test('names its sender only when that is not the viewer', () => {
    expect(proposalLine({ ...row, mine: false, actorName: 'Alex', reason: null })).toBe(
      'Judge · HP → 4 · from Alex'
    )
  })
})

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
    // The row's own name and track are untouched.
    expect(npc).toMatchObject({ name: 'Hill Worm Pattern Typhon', currentHp: 40, maxHp: 67 })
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
    expect(bare).toMatchObject({ name: 'Mule', pattern: null, statKind: 'sp' })
  })

  test('an important mech reads its EP and Heat, frozen or from its chassis', () => {
    const mule = SalvageUnionReference.Chassis.getByName('Mule')
    if (mule === undefined) throw new Error('no Mule in the reference')
    const body = newTrayNpc('chassis', mule, [], NOW)
    // Not yet important: nothing more is tracked, but it could be.
    const plain = readTrayNpc({ _id: 'n1', body })
    expect(plain).toMatchObject({ important: false, reactor: null, lastImportantRoll: null })
    expect(plain.track?.critical).toBe('critical-damage')

    const marked = readTrayNpc({
      _id: 'n1',
      body: { ...body, important: true, currentEp: 2, currentHeat: 3 }
    })
    expect(marked.reactor).toEqual({
      ep: 2,
      maxEp: mule.energyPoints,
      heat: 3,
      heatCap: mule.heatCapacity
    })
  })

  test('a Bio-Titan is never important, whatever its row says', () => {
    const npc = readTrayNpc({
      _id: 'n1',
      body: {
        refSchema: 'bio-titans',
        refSlug: 'typhon',
        name: 'Typhon',
        maxHp: 60,
        statKind: 'sp',
        important: true
      }
    })
    expect(npc).toMatchObject({ important: false, track: null, reactor: null })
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

  test('at 0 an NPC is down; a row from before the tray took instances reads by its name', () => {
    expect(readTrayNpc({ _id: 'n1', body: { name: 'Wretch', currentHp: 0, maxHp: 6 } }).down).toBe(
      true
    )
    const legacy = readTrayNpc({ _id: 'n2', body: { name: 'Scrap Hound' } })
    expect(legacy).toMatchObject({
      name: 'Scrap Hound',
      entity: null,
      pattern: null,
      down: false,
      lastRoll: null
    })
  })
})

test('a malformed group reads as none', () => {
  expect(readTrayNpc({ _id: 'x', body: { name: 'x', group: { id: 'band' } } }).group).toBeNull()
})
