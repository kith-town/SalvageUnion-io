/**
 * The entity model on its own terms. Parity with today's card helpers is
 * the UI library's `entityModelParity.test.ts`; this pins what the model
 * promises any reader (the SRD, the app, the Discord bot).
 */

import { describe, expect, test } from 'bun:test'
import { getChoices } from '../../actionResolution'
import { getModel } from '../../helpers'
import { EntitySchemaNames, SalvageUnionReference } from '../../index'
import type { RefMetaEntity } from '../../schemas/index'
import { entityTone, headerFill } from '../parts/fill'
import { toEntityModel } from '../toEntityModel'

const need = <T>(value: T | undefined | null, label: string): T => {
  if (value == null) throw new Error(`fixture missing: ${label}`)
  return value
}

const ALL = [...EntitySchemaNames].flatMap(
  schemaName => (getModel(schemaName)?.all() ?? []) as RefMetaEntity[]
)

describe('toEntityModel', () => {
  test('is serialisable for every entity: JSON round-trips it unchanged', () => {
    expect(ALL.length).toBeGreaterThan(1000)
    for (const entity of ALL) {
      const model = toEntityModel(entity)
      expect(JSON.parse(JSON.stringify(model))).toEqual(model)
    }
  })

  test('names every entity, with a linkable ref', () => {
    for (const entity of ALL) {
      const { ref, title } = toEntityModel(entity)
      expect(ref.id).toBe(entity.id)
      expect(ref.slug.length).toBeGreaterThan(0)
      expect(title.length).toBeGreaterThan(0)
      expect(ref.synthetic).toBeUndefined()
    }
  })

  test('a system: its stamp, tone, facts and traits (E17)', () => {
    const drill = need(SalvageUnionReference.Systems.getByName('Salvaging Drill'), 'drill')
    const model = toEntityModel(drill)
    expect(model.kind).toEqual({ stamp: 'System', type: 'System', domain: 'gear', nature: 'have' })
    expect(model.tone).toBe('tl-2')
    expect(model.facts.map(f => [f.short, f.value])).toEqual([
      ['TL', '2'],
      ['Slots', '3'],
      ['SV', '2']
    ])
    expect(model.traits.map(t => [t.name, t.ref?.slug])).toEqual([
      ['Dependable', 'dependable'],
      ['Salvaging', 'salvaging']
    ])
    expect(model.cite.page).toBe(drill.page)
  })

  test('an action: ink, a do-thing, its type as data and its facets as facts', () => {
    const action = need(
      SalvageUnionReference.Actions.all().find(a => a.range && a.damage && a.actionType),
      'ranged action with damage'
    )
    const model = toEntityModel(action)
    expect(model.tone).toBe('ink')
    expect(model.kind.nature).toBe('do')
    expect(model.kind.domain).toBe('action')
    expect(model.actionType).toBe(action.actionType)
    expect(model.facts.map(f => f.key)).toEqual(expect.arrayContaining(['range', 'damage']))
    expect(model.bookStats).toEqual([])
  })

  test('a range is spelled out in compact cells too, never C/M (RR6-09)', () => {
    const action = need(
      SalvageUnionReference.Actions.all().find(a => (a.range?.length ?? 0) > 1),
      'action with two range bands'
    )
    const range = need(
      toEntityModel(action).facts.find(f => f.key === 'range'),
      'range fact'
    )
    const bands = need(action.range, 'range bands')
    expect(range.value).toBe(bands.join(' / '))
    expect(range.shortValue).toBe(bands.join('/'))
  })

  test('a split action type keeps both halves, Mech and Pilot', () => {
    const ability = need(
      SalvageUnionReference.Abilities.all().find(a => typeof a.mechActionType === 'string'),
      'ability with a split action type'
    )
    const model = toEntityModel(ability)
    expect(model.mechActionType).toBe(ability.mechActionType)
    expect(model.actionType).toBeDefined()
  })

  test('a pattern names its chassis as parent and lists its loadout with multiplicity', () => {
    const leviathan = need(SalvageUnionReference.Chassis.getByName('Leviathan'), 'Leviathan')
    const destroyer = need(
      leviathan.patterns?.find(p => p.name === 'Destroyer'),
      'Destroyer pattern'
    )
    const model = toEntityModel(leviathan, undefined, { pattern: destroyer })
    expect(model.title).toBe('Destroyer')
    expect(model.kind.stamp).toBe('Pattern')
    expect(model.parent).toEqual({
      label: 'Pattern of',
      ref: { schemaName: 'chassis', id: leviathan.id, slug: 'leviathan', name: 'Leviathan' }
    })
    expect(model.ref.pattern).toBe('Destroyer')
    const systems = need(
      model.children.find(g => g.key === 'systems'),
      'systems group'
    )
    const installed = (destroyer.systems ?? []).reduce((sum, s) => sum + (s.count ?? 1), 0)
    expect(systems.items.length).toBe(installed)
  })

  test('a crawler commander is a synthetic child, never linked', () => {
    const crawler = need(
      SalvageUnionReference.Crawlers.all().find(c => 'npc' in c && c.npc),
      'crawler with a commander'
    )
    const npcs = need(
      toEntityModel(crawler).children.find(g => g.key === 'npcs'),
      'npcs group'
    )
    expect(npcs.items[0]?.synthetic).toBe(true)
    expect(npcs.items[0]?.id.startsWith(`${crawler.id}/`)).toBe(true)
  })

  test('a crawler never counts its bays: no fact names them (R46)', () => {
    const crawlers = (getModel('crawlers')?.all() ?? []) as RefMetaEntity[]
    expect(crawlers.length).toBeGreaterThan(0)
    for (const crawler of crawlers) {
      const bays = toEntityModel(crawler).facts.filter(fact =>
        /\bbays?\b/i.test(`${fact.key} ${fact.label} ${fact.short}`)
      )
      expect(bays).toEqual([])
    }
  })

  test('every guide leads with prose, from its first step when it has no preamble', () => {
    for (const guide of SalvageUnionReference.Guides.all()) {
      expect(toEntityModel(guide).lead, `no lead for "${guide.name}"`).toBeTruthy()
    }
    const salvaging = need(SalvageUnionReference.Guides.getByName('Salvaging'), 'Salvaging')
    expect(salvaging.content ?? []).toEqual([])
    expect(toEntityModel(salvaging).lead).toStartWith('Area Salvaging represents scouring')
  })

  test("an instance changes identity only where a player's copy does", () => {
    const mule = need(SalvageUnionReference.Chassis.getByName('Mule'), 'Mule')
    const model = toEntityModel(mule, {
      title: 'Old Faithful',
      userMade: true,
      condition: 'damaged'
    })
    expect(model.title).toBe('Old Faithful')
    expect(model.userMade).toBe(true)
    expect(model.ref.name).toBe('Mule')
    expect(toEntityModel(mule).userMade).toBeUndefined()
  })
})

describe('entityTone', () => {
  const base = { id: 'test', name: 'Test', source: 'Salvage Union Workshop Manual', page: 1 }
  const as = (record: object) => record as unknown as RefMetaEntity

  test('a rules entry wears rules blue', () => {
    for (const schema of [
      'guides',
      'keywords',
      'traits',
      'distances',
      'sources',
      'roll-tables'
    ] as const) {
      expect(entityTone(schema, as({ ...base, blackMarket: false }))).toBe('wk-line')
    }
  })

  test('a guide wears rules blue, a creation guide its unit, Heat its red, Crawler Downtime pink', () => {
    for (const guideType of ['downtime', 'gameplay']) {
      expect(entityTone('guides', as({ ...base, guideType }))).toBe('wk-line')
    }
    expect(entityTone('guides', as({ ...base, guideType: 'character-creation' }))).toBe('pilot')
    expect(entityTone('guides', as({ ...base, guideType: 'mech-creation' }))).toBe('mech')
    expect(entityTone('guides', as({ ...base, guideType: 'crawler-creation' }))).toBe('crawler')
    expect(entityTone('guides', as({ ...base, name: 'Heat', guideType: 'gameplay' }))).toBe('heat')
    expect(
      entityTone('guides', as({ ...base, name: 'Crawler Downtime', guideType: 'downtime' }))
    ).toBe('crawler')
  })

  test('black-market goods with no tech level are ink-2', () => {
    expect(entityTone('systems', as({ ...base, blackMarket: true }))).toBe('ink-2')
  })

  test('gear rides the tech-level ramp, Bio and Nanite included', () => {
    expect(entityTone('drones', as({ ...base, techLevel: 3 }))).toBe('tl-3')
    expect(entityTone('equipment', as({ ...base, techLevel: 'B' }))).toBe('tl-b')
    expect(entityTone('drones', as({ ...base, techLevel: 'N' }))).toBe('tl-n')
  })

  test('pilot equipment wears the pilot orange, never TL blue (ruleset §3.8)', () => {
    expect(entityTone('equipment', as({ ...base, techLevel: 1 }))).toBe('pilot')
    expect(entityTone('equipment', as({ ...base, techLevel: 6 }))).toBe('pilot')
  })

  test('systems and modules wear their tech level, as the book heads them (pp. 162–164, 188–190)', () => {
    expect(entityTone('systems', as({ ...base, techLevel: 1 }))).toBe('tl-1')
    expect(entityTone('systems', as({ ...base, techLevel: 6 }))).toBe('tl-6')
    expect(entityTone('modules', as({ ...base, techLevel: 3 }))).toBe('tl-3')
    expect(entityTone('modules', as({ ...base, techLevel: 'N' }))).toBe('tl-n')
    expect(entityTone('systems', as({ ...base, techLevel: 'B' }))).toBe('tl-b')
  })

  test('a chassis is mech, a bio-chassis bio gear’s green; an action is ink', () => {
    expect(entityTone('chassis', as(base))).toBe('mech')
    expect(entityTone('chassis', as({ ...base, techLevel: 'B' }))).toBe('tl-b')
    expect(entityTone('actions', as(base))).toBe('ink')
  })

  test('a Hybrid class wears the tier rust its abilities wear, a Core class pilot orange', () => {
    const classes = SalvageUnionReference.Classes.all()
    const hybrid = classes.find(c => 'hybrid' in c && c.hybrid === true)
    const core = classes.find(c => !('hybrid' in c && c.hybrid === true))
    if (!hybrid || !core) throw new Error('fixtures missing')
    expect(entityTone('classes', hybrid)).toBe('tier-hybrid')
    expect(entityTone('classes', core)).not.toBe('tier-hybrid')
  })

  test('abilities take their tier tone: core, advanced or hybrid, legendary', () => {
    const tones = new Set(
      SalvageUnionReference.Abilities.all().map(a => entityTone('abilities', a))
    )
    expect([...tones].sort()).toEqual(['crawler', 'pilot', 'tier-hybrid'])
    const toneOf = (tree: string) => {
      const ability = SalvageUnionReference.Abilities.all().find(a => a.tree === tree)
      return entityTone('abilities', need(ability, tree))
    }
    expect(toneOf('Hacking')).toBe('pilot')
    expect(toneOf('Advanced Hacking')).toBe('tier-hybrid')
    expect(toneOf('Cyborg')).toBe('tier-hybrid')
    expect(toneOf('Legendary Hacker')).toBe('crawler')
  })
})

describe('headerFill (E12)', () => {
  test('a have-thing wears its tone in every form', () => {
    const mule = need(SalvageUnionReference.Chassis.getByName('Mule'), 'Mule')
    expect(headerFill(mule, 'row')).toBe('tone')
    expect(headerFill(mule, 'page')).toBe('tone')
  })

  test('an ability is ink on a card or page; its Compact wears its tier tone', () => {
    const ability = need(SalvageUnionReference.Abilities.all()[0], 'an ability')
    expect(headerFill(ability, 'row')).toBe('tone')
    expect(headerFill(ability, 'card')).toBe('ink')
    expect(headerFill(ability, 'page')).toBe('ink')
  })

  test('an action is ink everywhere', () => {
    const action = need(SalvageUnionReference.Actions.all()[0], 'an action')
    expect(headerFill(action, 'row')).toBe('ink')
  })
})

describe('a vehicle’s systems', () => {
  const vehicle = (name: string) =>
    need(SalvageUnionReference.getByNameIn('vehicles', name), name) as RefMetaEntity

  test('an action name that is a systems entry is a Systems child, the drone way', () => {
    const model = toEntityModel(vehicle('Fighting Box Wheel'))
    expect(model.children.map(g => [g.label, g.items.map(i => i.name)])).toEqual([
      ['Systems', ['Locomotion System', '.50 Cal Machine Gun']]
    ])
    expect(model.actions).toEqual([])
  })

  test("a name with no systems entry is a Systems child too: the vehicle's own action", () => {
    const model = toEntityModel(vehicle('Power Loader'))
    // The book's "Locomotion System / Rigging Arm x 2", in its order and count;
    // "Rigging Arm (Vehicle)" is the vehicle's own action, printed "Rigging Arm".
    expect(model.children.map(g => [g.label, g.items.map(i => i.name)])).toEqual([
      ['Systems', ['Locomotion System', 'Rigging Arm', 'Rigging Arm']]
    ])
    expect(model.children[0]?.items.map(i => i.schemaName)).toEqual([
      'systems',
      'actions',
      'actions'
    ])
    // No ACTIONS slab: every item is a card.
    expect(model.actions).toEqual([])
  })

  test('a vehicle with only its own actions draws them all as Systems children', () => {
    const boat = toEntityModel(vehicle('E-Boat'))
    expect(boat.children.map(g => [g.label, g.items.map(i => i.name)])).toEqual([
      ['Systems', ['Integrated Amphibious Locomotion System']]
    ])
    expect(boat.actions).toEqual([])
    const trackbox = toEntityModel(vehicle('Tombstone Trackbox'))
    expect(trackbox.children.map(g => [g.label, g.items.map(i => i.name)])).toEqual([
      ['Systems', ['Locomotion System', 'Shanty Home']]
    ])
    expect(trackbox.actions).toEqual([])
  })

  test('every vehicle draws every item it lists as a card, with no ACTIONS left', () => {
    for (const v of SalvageUnionReference.Vehicles.all()) {
      const model = toEntityModel(v as RefMetaEntity)
      const listed = 'actions' in v && Array.isArray(v.actions) ? v.actions.length : 0
      const items = model.children.find(g => g.label === 'Systems')?.items ?? []
      expect([v.name, items.length]).toEqual([v.name, listed])
      expect([v.name, model.actions.length]).toEqual([v.name, 0])
    }
  })
})

describe('toEntityModel — a player copy with picks and a host Tech Level', () => {
  const sniper = need(
    SalvageUnionReference.Equipment.getByName('Custom Sniper Rifle'),
    'Custom Sniper Rifle'
  ) as RefMetaEntity
  const action = need(
    SalvageUnionReference.Actions.getByName('Custom Sniper Rifle'),
    'Custom Sniper Rifle action'
  ) as RefMetaEntity
  const WEAPON_TYPE = 'd2e3f4a5-b6c7-4d8e-9f0a-1b2c3d4e5f6a'
  const MODIFICATION = '8688eb63-550c-4d06-9b50-e1649c442da6'
  const selections = {
    [WEAPON_TYPE]: ['Energy'],
    [MODIFICATION]: ['Rangefinder', 'High Calibre Rounds', 'Silencer']
  }
  // Tech Level is a fact; Damage and Range are keyword datavalues, its traits.
  const fact = (model: ReturnType<typeof toEntityModel>, label: string) =>
    model.facts.find(f => f.label === label)?.value ??
    model.traits.find(t => t.name === label)?.param
  const traitNames = (model: ReturnType<typeof toEntityModel>) => model.traits.map(t => t.name)

  test("bare, it is the book: the crawler's Tech Level, 2 SP, Long", () => {
    const model = toEntityModel(sniper)
    expect(fact(model, 'Tech Level')).toBe('CL')
    expect(fact(model, 'Damage')).toBe('2 SP')
    expect(fact(model, 'Range')).toBe('Long')
  })

  test("the picks and the crawler's Tech Level change Range, Damage and traits", () => {
    const model = toEntityModel(sniper, { selections, techLevel: 3 })
    expect(fact(model, 'Tech Level')).toBe('3')
    // 2 SP, +1 per Tech Level after the first (Workshop Manual p.50), +1 High Calibre.
    expect(fact(model, 'Damage')).toBe('5 SP')
    expect(fact(model, 'Range')).toBe('Far')
    expect(traitNames(model)).toEqual(expect.arrayContaining(['Energy', 'Silent']))
  })

  test('its self-action takes the item choices it is handed', () => {
    const choices = need(getChoices(sniper), 'Custom Sniper Rifle choices')
    const model = toEntityModel(action, { selections, techLevel: 2 }, { choices })
    expect(fact(model, 'Damage')).toBe('4 SP')
    expect(fact(model, 'Range')).toBe('Far')
    expect(traitNames(model)).toEqual(expect.arrayContaining(['Energy', 'Silent']))
  })

  test('a host Tech Level never changes what does not scale', () => {
    const plain = need(SalvageUnionReference.Equipment.all()[0], 'equipment') as RefMetaEntity
    expect(toEntityModel(plain, { techLevel: 6 }).facts).toEqual(toEntityModel(plain).facts)
  })
})

describe("toEntityModel — class-granted gear's Tech Level is the crawler's (R44)", () => {
  const fact = (model: ReturnType<typeof toEntityModel>, label: string) =>
    model.facts.find(f => f.label === label)?.value
  const byName = (name: string) => {
    const item = SalvageUnionReference.Equipment.getByName(name)
    if (!item) throw new Error(`${name} missing`)
    return item
  }

  test('bare, it reads CL and wears the class orange', () => {
    const model = toEntityModel(byName('Camo Suit'))
    expect(fact(model, 'Tech Level')).toBe('CL')
    expect(model.tone).toBe('pilot')
  })

  test("a host's level is its level, scaling or not", () => {
    expect(fact(toEntityModel(byName('Camo Suit'), { techLevel: 4 }), 'Tech Level')).toBe('4')
  })

  test('Mecha Companion keeps its Tech 3 floor (Core Book p.68)', () => {
    const mecha = byName('Mecha Companion')
    expect(fact(toEntityModel(mecha), 'Tech Level')).toBe('CL 3+')
    expect(fact(toEntityModel(mecha, { techLevel: 2 }), 'Tech Level')).toBe('3')
    expect(fact(toEntityModel(mecha, { techLevel: 5 }), 'Tech Level')).toBe('5')
  })
})
