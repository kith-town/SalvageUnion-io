import { describe, expect, test } from 'bun:test'
import { SalvageUnionReference } from 'salvageunion-reference'
import { crawlerFixture, npcFixture, softLinkFixture } from '../../../components/__tests__/fixtures'
import {
  assignmentFor,
  crewAssignmentsOf,
  crewSlotsOf,
  denizenTemplate,
  isNpcDown,
  npcAsReferenceEntity,
  npcIdentityLine,
  npcKicker,
  resolveNpcAction,
  slotFromParam,
  slotParam,
  statFillFromReference
} from '../npcModel'

/**
 * A built NPC read against the reference (ADR-044): slugs on the record,
 * names in the card; the crew slots a crawler has; when an NPC is down.
 */

function veteran() {
  const ref = SalvageUnionReference.NPCs.getByName('Veteran')
  if (!ref) throw new Error('Veteran is in npcs.json')
  return ref
}

describe('a reference template fills the stat block, actions as slugs (Q3)', () => {
  test('the Veteran', () => {
    const fill = statFillFromReference(veteran())
    expect(fill).toEqual({
      templateRef: { schema: 'npcs', slug: 'veteran' },
      hitPoints: 9,
      damageType: 'HP',
      actions: ['green-laser-rifle-veteran', 'portable-comms-unit-npc'],
      traits: []
    })
  })

  test('an SP template keeps its damage type and its traits, amounts and all', () => {
    const ref = SalvageUnionReference.NPCs.getByName('Super Android Strikebreaker')
    if (!ref) throw new Error('in npcs.json')
    const fill = statFillFromReference(ref)
    expect(fill.damageType).toBe('SP')
    expect(fill.traits).toEqual([{ type: 'Fast' }])
  })
})

describe('the NPC as an npcs entity', () => {
  test('its action slugs resolve back to the book’s names', () => {
    const entity = npcAsReferenceEntity({
      ...npcFixture({ id: 'n1' }),
      actions: ['green-laser-rifle-veteran', 'portable-comms-unit-npc']
    })
    expect(entity.schemaName).toBe('npcs')
    expect(entity.actions).toEqual(['Green Laser Rifle (Veteran)', 'Portable Comms Unit (NPC)'])
    expect(entity.hitPoints).toBe(9)
  })

  test('only the player’s own words become its content (D5)', () => {
    expect(npcAsReferenceEntity(npcFixture({ id: 'n1' })).content).toBeUndefined()
    expect(
      npcAsReferenceEntity(npcFixture({ id: 'n1', description: 'Steady hands.' })).content
    ).toEqual([{ type: 'paragraph', value: 'Steady hands.' }])
  })

  test('the kicker names what it was built from, never the kind (D9, EDL E9)', () => {
    expect(npcKicker({ templateRef: { schema: 'npcs', slug: 'veteran' } })).toBe('From Veteran')
    expect(npcKicker({ templateRef: { schema: 'crawler-bays', slug: 'med-bay' } })).toBe(
      'Crawler crew · Med Bay'
    )
    expect(npcKicker({})).toBeUndefined()
  })

  test('the identity line, in the book’s "//" voice', () => {
    expect(
      npcIdentityLine({
        ...npcFixture({ id: 'n1' }),
        position: 'Doc',
        keepsake: 'a dented tin of boiled sweets',
        motto: 'Bleed later.'
      })
    ).toBe('Position: Doc // Keepsake: a dented tin of boiled sweets // Motto: Bleed later.')
  })
})

describe('down (ADR-007; D2)', () => {
  test('at 0 of ≥1 HP an NPC is down', () => {
    expect(isNpcDown({ hitPoints: 4, currentHP: 0 })).toBe(true)
    expect(isNpcDown({ hitPoints: 4 })).toBe(false)
  })

  test('an NPC with no HP to lose — the Augmented A.I. — is never down', () => {
    expect(isNpcDown({ hitPoints: 0 })).toBe(false)
    expect(isNpcDown({ hitPoints: 0, currentHP: 0 })).toBe(false)
  })
})

describe('a crawler’s crew slots', () => {
  const crawler = crawlerFixture({
    id: 'c1',
    type: 'augmented',
    crawlerBays: [
      { bayRef: 'command-bay', npcName: 'Ilsa Varn' },
      { bayRef: 'med-bay' },
      { bayRef: 'med-bay' }
    ]
  })

  test('the type first, then one per bay, a bay listed twice once', () => {
    const slots = crewSlotsOf(crawler)
    expect(slots.map(s => s.label)).toEqual(['Type · Augmented', 'Command Bay', 'Med Bay'])
    expect(slots[0]).toMatchObject({ position: 'Union Crawler A.I.', hitPoints: 0 })
    expect(slots[1]).toMatchObject({ position: 'Princeps', hitPoints: 4, bookName: 'Ilsa Varn' })
    expect(slots[2]?.choices.map(c => c.name)).toEqual(['Name', 'Description', 'Keepsake', 'Motto'])
  })

  test('the A.I. has a table to roll on; a bay’s Keepsake does not (D1)', () => {
    const [type, , med] = crewSlotsOf(crawler)
    expect(type?.choices.find(c => c.name === 'A.I. Personality')?.source).toMatchObject({
      kind: 'table',
      rollTable: 'A.I. Personality'
    })
    expect(med?.choices.find(c => c.name === 'Keepsake')?.source?.kind).toBe('text')
  })

  test('an untyped crawler has no type slot', () => {
    expect(crewSlotsOf({ crawlerBays: [{ bayRef: 'med-bay' }] }).map(s => s.label)).toEqual([
      'Med Bay'
    ])
  })

  test('the link filling a slot, and the assignment it makes', () => {
    const link = softLinkFixture('npc-to-crawler', 'n1', 'c1')
    const npc = npcFixture({ id: 'n1', name: 'Doc Ambrose' })
    const crew = crewAssignmentsOf([link], 'c1', id => (id === 'n1' ? npc : null))
    expect(assignmentFor(crew, { kind: 'bay', bayRef: 'med-bay' })?.npc?.name).toBe('Doc Ambrose')
    expect(assignmentFor(crew, { kind: 'type' })).toBeUndefined()
    // A link whose NPC cannot be read stays an assignment, with no NPC.
    expect(crewAssignmentsOf([link], 'c1', () => null)[0]?.npc).toBeNull()
  })

  test('a slot round-trips through its URL param (D8)', () => {
    expect(slotFromParam('med-bay')).toEqual({ kind: 'bay', bayRef: 'med-bay' })
    expect(slotFromParam('type')).toEqual({ kind: 'type' })
    expect(slotFromParam(undefined)).toBeUndefined()
    expect(slotParam({ kind: 'bay', bayRef: 'med-bay' })).toBe('med-bay')
  })
})

describe('any Reference denizen is a template (ADR-067 §2)', () => {
  test('a Bio-Titan fills its Structure Points as SP, its actions as slugs', () => {
    const scylla = denizenTemplate({ schema: 'bio-titans', slug: 'scylla' })
    if (scylla === null) throw new Error('Scylla is in the reference')
    const fill = statFillFromReference(scylla, 'bio-titans')
    expect(fill.templateRef).toEqual({ schema: 'bio-titans', slug: 'scylla' })
    expect(fill.damageType).toBe('SP')
    expect(fill.hitPoints).toBe(scylla.structurePoints ?? -1)
    expect(fill.actions.length).toBeGreaterThan(0)
    expect(fill.actions.every(slug => resolveNpcAction(slug) !== null)).toBe(true)
    expect(npcKicker(fill)).toBe('From Scylla')
  })

  test('a creature keeps its Hit Points as HP', () => {
    const [creature] = SalvageUnionReference.Creatures.all()
    if (creature === undefined) throw new Error('the reference has creatures')
    const fill = statFillFromReference(creature, 'creatures')
    expect(fill.damageType).toBe('HP')
    expect(fill.hitPoints).toBe(creature.hitPoints)
  })

  test('crew templates are not denizens', () => {
    expect(denizenTemplate({ schema: 'crawlers', slug: 'augmented' })).toBeNull()
  })
})

describe('an NPC that takes SP reads as Structure Points on its card', () => {
  test('SP wears the SP stat; HP keeps Hit Points', () => {
    const base = { name: 'Hull', hitPoints: 12, actions: [], traits: [] }
    const sp = npcAsReferenceEntity({ ...base, damageType: 'SP' }) as Record<string, unknown>
    expect(sp.structurePoints).toBe(12)
    expect(sp.hitPoints).toBeUndefined()
    const hp = npcAsReferenceEntity({ ...base, damageType: 'HP' }) as Record<string, unknown>
    expect(hp.hitPoints).toBe(12)
    expect(hp.structurePoints).toBeUndefined()
  })
})
