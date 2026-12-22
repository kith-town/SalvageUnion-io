/**
 * Starter Set seed guards.
 *
 * The seed rows are static templates (`starterSet.ts`), read as reference data
 * and never stored; a player plays one only by copying it (`copyStarter.ts`).
 * They reference the `salvageunion-reference` dataset by hard-coded slug. These
 * tests are the safety net:
 *   1. Every row strict-parses its Zod schema (an invalid row fails CI, not a
 *      player's copy).
 *   2. Every reference ref still resolves (a dataset rename fails CI instead of
 *      silently orphaning a seeded mech/pilot/crawler).
 *   3. Copying a template lands a fresh, parsing build in the store, in the
 *      container the player chose, and leaves the template untouched.
 *
 * The reference dataset is preloaded via bunfig.toml.
 */

import { afterEach, beforeEach, describe, expect, test } from 'bun:test'
import { SHELF } from 'game-domain/container'
import { resolveEffectiveCrawlerLevel } from 'game-domain/crawlerLevel'
import { CrawlerSchema } from 'game-domain/schemas/crawler'
import { MechSchema } from 'game-domain/schemas/mech'
import { PilotSchema } from 'game-domain/schemas/pilot'
import { SoftLinkSchema } from 'game-domain/schemas/softLink'
import {
  QUICKSTART_MECHS,
  QUICKSTART_PILOTS,
  QUICKSTART_SOFT_LINKS
} from 'game-domain/starterSet/quickstart'
import {
  STARTER_CRAWLERS,
  STARTER_MECHS,
  STARTER_PILOTS,
  STARTER_SOFT_LINKS
} from 'game-domain/starterSet/starterSet'
import { nameToSlug, SalvageUnionReference } from 'salvageunion-reference'
import {
  crawlerMaxSP,
  mechMaxEP,
  mechMaxHeat,
  mechMaxSP,
  pilotMaxAP,
  pilotMaxHP,
  resolveChassisRef,
  resolveModuleRef,
  resolveSystemRef
} from 'salvageunion-reference/rules'
import { resetStores } from '../../../replica/__tests__/resetStores'
import { withSignedInBackend } from '../../../replica/__tests__/signedInBackend'
import { LIVE_SHEET_MANUAL } from '../../../replica/provenance'
import { units, useUnits } from '../../../replica/units'
import { findNpcChoiceByName, resolveCrawlerBay, resolveCrawlerType } from '../../crawlerRefs'
import { seedDefaultCrawlerBays } from '../../wizard/crawlerFormState'
import { copyStarter, copyStarterCrew, copyStarterPilot, starterMechOf } from '../copyStarter'

// Copying is a write, and building needs an account: these run signed in.
withSignedInBackend()

/** True when some reference entity of `all` slugifies to `slug`. */
function slugExists(all: ReadonlyArray<{ name: string }>, slug: string): boolean {
  return all.some(e => nameToSlug(e.name) === slug)
}

describe('Starter Set seed — schema validity', () => {
  test('every pilot strict-parses', () => {
    for (const p of STARTER_PILOTS) expect(() => PilotSchema.parse(p)).not.toThrow()
  })

  test('every mech strict-parses', () => {
    for (const m of STARTER_MECHS) expect(() => MechSchema.parse(m)).not.toThrow()
  })

  test('every crawler strict-parses', () => {
    for (const c of STARTER_CRAWLERS) expect(() => CrawlerSchema.parse(c)).not.toThrow()
  })

  test('every soft link strict-parses', () => {
    for (const l of STARTER_SOFT_LINKS) expect(() => SoftLinkSchema.parse(l)).not.toThrow()
  })

  test('all seeded rows land on the Shelf', () => {
    // The set has no container of its own (ADR-030 §2), so every row is
    // explicitly shelved rather than undecided.
    for (const e of [...STARTER_PILOTS, ...STARTER_MECHS, ...STARTER_CRAWLERS]) {
      expect(e.gameId).toBeNull()
    }
  })

  test('every pilot, mech, and the crawler carry seeded flavor text', () => {
    for (const p of STARTER_PILOTS) expect(p.description?.length ?? 0).toBeGreaterThan(0)
    for (const c of STARTER_CRAWLERS) expect(c.description?.length ?? 0).toBeGreaterThan(0)
  })

  test('every mech carries its Description, Appearance and Quirk, each in its own field', () => {
    for (const m of STARTER_MECHS) {
      for (const text of [m.description, m.appearance, m.quirk]) {
        expect(text?.length ?? 0).toBeGreaterThan(0)
        // No field restates another's label: the sheet labels each one.
        expect(text).not.toMatch(/(Description|Appearance|Quirk):/)
      }
    }
  })

  test('ids are unique across the whole seed', () => {
    const ids = [
      ...STARTER_PILOTS.map(p => p.id),
      ...STARTER_MECHS.map(m => m.id),
      ...STARTER_CRAWLERS.map(c => c.id),
      ...STARTER_SOFT_LINKS.map(l => l.id)
    ]
    expect(new Set(ids).size).toBe(ids.length)
  })
})

describe('Starter Set seed — reference refs resolve (drift guard)', () => {
  test('pilot class / ability / equipment refs resolve', () => {
    const classes = SalvageUnionReference.Classes.all()
    const abilities = SalvageUnionReference.Abilities.all()
    const equipment = SalvageUnionReference.Equipment.all()
    for (const p of STARTER_PILOTS) {
      expect(slugExists(classes, p.classRef)).toBe(true)
      for (const a of p.abilities) expect(slugExists(abilities, a)).toBe(true)
      for (const e of p.equipment) expect(slugExists(equipment, e)).toBe(true)
    }
  })

  test('mech chassis / system / module refs resolve', () => {
    for (const m of STARTER_MECHS) {
      expect(resolveChassisRef(m.chassisRef)).toBeTruthy()
      for (const s of m.systems) expect(resolveSystemRef(s)).toBeTruthy()
      for (const mod of m.modules) expect(resolveModuleRef(mod)).toBeTruthy()
    }
  })

  test('crawler type, every bay ref, and every crawler system resolve', () => {
    for (const c of STARTER_CRAWLERS) {
      if (c.type) expect(resolveCrawlerType(c.type)).not.toBeNull()
      for (const bay of c.crawlerBays ?? []) {
        expect(resolveCrawlerBay(bay.bayRef)).not.toBeNull()
      }
      for (const s of c.systems) expect(resolveSystemRef(s)).toBeTruthy()
    }
  })

  test('the crawler carries the same bay slugs a wizard-built crawler is seeded with', () => {
    const seeded = seedDefaultCrawlerBays().map(bay => bay.bayRef)
    for (const c of STARTER_CRAWLERS) {
      expect((c.crawlerBays ?? []).map(bay => bay.bayRef).sort()).toEqual(seeded.sort())
    }
  })

  test('every stored Keepsake/Motto choice id matches its NPC in the reference data', () => {
    for (const c of STARTER_CRAWLERS) {
      const bayChoices = c.bayChoices ?? {}

      // Each bay's stored choice ids are exactly that bay NPC's Keepsake + Motto.
      for (const bay of c.crawlerBays ?? []) {
        const stored = Object.keys(bayChoices[bay.bayRef] ?? {})
        if (stored.length === 0) continue
        const npc = resolveCrawlerBay(bay.bayRef)?.npc
        const keepsakeId = findNpcChoiceByName(npc, 'Keepsake')?.id
        const mottoId = findNpcChoiceByName(npc, 'Motto')?.id
        expect(keepsakeId).toBeTruthy()
        expect(mottoId).toBeTruthy()
        if (!keepsakeId || !mottoId) throw new Error('missing Keepsake/Motto choice ids')
        expect([...stored].sort()).toEqual([keepsakeId, mottoId].sort())
      }

      // The crawler-type NPC's stored choice ids are its Keepsake + Motto.
      if (c.type) {
        const stored = Object.keys(bayChoices[c.type] ?? {})
        if (stored.length > 0) {
          const npc = resolveCrawlerType(c.type)?.npc
          const keepsakeId = findNpcChoiceByName(npc, 'Keepsake')?.id
          const mottoId = findNpcChoiceByName(npc, 'Motto')?.id
          expect(keepsakeId).toBeTruthy()
          expect(mottoId).toBeTruthy()
          if (!keepsakeId || !mottoId) throw new Error('missing Keepsake/Motto choice ids')
          expect([...stored].sort()).toEqual([keepsakeId, mottoId].sort())
        }
      }
    }
  })
})

describe('Starter Set seed — derived stats match the canonical chassis', () => {
  // Structure Points / Energy Points / Heat Capacity from the Starter Set Parts
  // Catalogue (the canonical chassis stat blocks), keyed by seeded mech id.
  // Five of the six also match the Reclamation-of-the-Wastes pre-gen sheets; the
  // Bobcat's pre-gen sheet misprints 10/10/6, so we assert its catalogue value.
  const SHEET_MECH_STATS: Record<string, { sp: number; ep: number; heat: number }> = {
    'starter-mech-scrapper': { sp: 9, ep: 9, heat: 8 },
    'starter-mech-spectrum': { sp: 17, ep: 11, heat: 3 },
    'starter-mech-mule': { sp: 12, ep: 4, heat: 6 },
    'starter-mech-bobcat': { sp: 11, ep: 8, heat: 8 },
    'starter-mech-mazona': { sp: 5, ep: 10, heat: 6 },
    'starter-mech-thresher': { sp: 15, ep: 6, heat: 10 }
  }

  test('every mech derives its canonical chassis SP / EP / Heat', () => {
    for (const m of STARTER_MECHS) {
      const expected = SHEET_MECH_STATS[m.id]
      if (!expected) throw new Error(`no sheet stats declared for ${m.id}`)
      const chassis = resolveChassisRef(m.chassisRef)
      expect(mechMaxSP(m, chassis)).toBe(expected.sp)
      expect(mechMaxEP(m, chassis)).toBe(expected.ep)
      expect(mechMaxHeat(m, chassis)).toBe(expected.heat)
    }
  })

  test('every pilot derives 10 HP / 5 AP', () => {
    for (const p of STARTER_PILOTS) {
      expect(pilotMaxHP(p)).toBe(10)
      expect(pilotMaxAP(p)).toBe(5)
    }
  })

  test('Crawler #430 derives 20 SP (Tech Level 1)', () => {
    for (const c of STARTER_CRAWLERS) {
      expect(crawlerMaxSP(c)).toBe(20)
    }
  })
})

describe('Starter Set seed — soft link integrity', () => {
  const pilotIds = new Set(STARTER_PILOTS.map(p => p.id))
  const mechIds = new Set(STARTER_MECHS.map(m => m.id))
  const crawlerIds = new Set(STARTER_CRAWLERS.map(c => c.id))

  test('one mech-to-pilot, one pilot-to-crawler and one mech-to-crawler link per pilot', () => {
    // The mech docks by its own link (ADR-037), so a pilot-only crew link no
    // longer puts the mech in the bay.
    expect(STARTER_SOFT_LINKS).toHaveLength(STARTER_PILOTS.length * 3)
    for (const type of ['mech-to-pilot', 'pilot-to-crawler', 'mech-to-crawler'] as const) {
      expect(STARTER_SOFT_LINKS.filter(l => l.type === type)).toHaveLength(STARTER_PILOTS.length)
    }
  })

  test('every link endpoint references a seeded entity of the right type', () => {
    for (const l of STARTER_SOFT_LINKS) {
      if (l.type === 'mech-to-pilot') {
        expect(mechIds.has(l.from.id)).toBe(true)
        expect(pilotIds.has(l.to.id)).toBe(true)
      } else if (l.type === 'mech-to-crawler') {
        expect(mechIds.has(l.from.id)).toBe(true)
        expect(crawlerIds.has(l.to.id)).toBe(true)
      } else {
        expect(pilotIds.has(l.from.id)).toBe(true)
        expect(crawlerIds.has(l.to.id)).toBe(true)
      }
    }
  })
})

describe('Starter Set — copying a template', () => {
  beforeEach(resetStores)
  afterEach(resetStores)

  const [pilotTemplate] = STARTER_PILOTS
  if (pilotTemplate === undefined) throw new Error('The Starter Set has no pilots')

  test('lands in your shelves as a build of the player’s own, and parses', async () => {
    const copied = await copyStarter('pilot', pilotTemplate.id, SHELF)

    const [stored] = useUnits.getState().list('pilot')
    expect(stored?.id).toBe(copied.id)
    expect(stored?.name).toBe(pilotTemplate.name)
    expect(stored?.gameId).toBeNull()
    expect(() => PilotSchema.parse(stored)).not.toThrow()
  })

  test('lands in the Campaign the player chose', async () => {
    await copyStarter('mech', STARTER_MECHS[0]?.id as string, { kind: 'game', gameId: 'g1' })
    const [stored] = useUnits.getState().list('mech')
    expect(stored?.gameId).toBe('g1')
  })

  /**
   * A copy is a new thing, so it gets its own id. A template's id in an account
   * would be the `appId` every player's copy is addressed by, and a duplicate
   * resolves to the oldest row — the second player's writes would be refused as
   * edits to somebody else's entity.
   */
  test('gets a fresh UUID, with the template recorded as its seedRef', async () => {
    const first = await copyStarter('pilot', pilotTemplate.id, SHELF)
    const second = await copyStarter('pilot', pilotTemplate.id, SHELF)

    expect(first.id).not.toBe(pilotTemplate.id)
    expect(first.id).not.toBe(second.id)
    expect(first.id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-/i)
    for (const row of useUnits.getState().list('pilot')) expect(row.seedRef).toBe(pilotTemplate.id)
  })

  test('leaves the template exactly as it was', async () => {
    const before = structuredClone(pilotTemplate)
    const copied = await copyStarter('pilot', pilotTemplate.id, SHELF)
    await useUnits
      .getState()
      .update('pilot', copied.id, { name: 'Renamed', currentHP: 1 }, LIVE_SHEET_MANUAL)

    expect(pilotTemplate).toEqual(before)
  })

  test('copies nothing that is not in the Starter Set', async () => {
    await expect(copyStarter('pilot', 'not-a-template', SHELF)).rejects.toThrow(/no book crew/)
    expect(useUnits.getState().list('pilot')).toHaveLength(0)
  })
})

describe('copyStarterPilot — a pilot with the mech their book gives them', () => {
  beforeEach(resetStores)
  afterEach(resetStores)

  test('the pair lands together, the mech already assigned', async () => {
    expect(starterMechOf('starter-pilot-bonesaw')?.name).toBe('Scrapper')
    const made = await copyStarterPilot('starter-pilot-bonesaw', { kind: 'game', gameId: 'g1' })
    const state = useUnits.getState()
    expect(state.list('pilot').map(p => [p.id, p.gameId])).toEqual([[made.id, 'g1']])
    expect(state.list('mech').map(m => [m.id, m.name, m.gameId])).toEqual([
      [made.mech?.id as string, 'Scrapper', 'g1']
    ])
    expect(state.softLinks.map(l => [l.type, l.from.id, l.to.id])).toEqual([
      ['mech-to-pilot', made.mech?.id as string, made.id]
    ])
  })

  test('a mech that is refused takes the pilot back with it', async () => {
    const real = units.create
    units.create = ((type, data) =>
      type === 'mech' ? Promise.reject(new Error('refused')) : real(type, data)) as typeof real
    try {
      await expect(copyStarterPilot('starter-pilot-bonesaw', SHELF)).rejects.toThrow('refused')
    } finally {
      units.create = real
    }
    expect(useUnits.getState().list('pilot')).toHaveLength(0)
    expect(useUnits.getState().list('mech')).toHaveLength(0)
  })
})

describe('copyStarterCrew — the whole crew in one go', () => {
  beforeEach(resetStores)
  afterEach(resetStores)

  test('copies every build into the container, linked as the box links them', async () => {
    const result = await copyStarterCrew({ kind: 'game', gameId: 'g1' })
    const state = useUnits.getState()
    const pilots = state.list('pilot')
    const mechs = state.list('mech')
    const crawlers = state.list('crawler')

    expect(pilots).toHaveLength(STARTER_PILOTS.length)
    expect(mechs).toHaveLength(STARTER_MECHS.length)
    expect(crawlers).toHaveLength(STARTER_CRAWLERS.length)
    expect(result).toEqual({
      builds: STARTER_PILOTS.length + STARTER_MECHS.length + STARTER_CRAWLERS.length,
      links: STARTER_SOFT_LINKS.length
    })
    for (const row of [...pilots, ...mechs, ...crawlers]) expect(row.gameId).toBe('g1')

    // Every link joins two copies, never a template.
    const copied = new Set([...pilots, ...mechs, ...crawlers].map(row => row.id))
    const links = state.softLinks
    expect(links).toHaveLength(STARTER_SOFT_LINKS.length)
    for (const link of links) {
      expect(copied.has(link.from.id)).toBe(true)
      expect(copied.has(link.to.id)).toBe(true)
    }

    // Bonesaw's copy flies the Scrapper's copy, as on the sheet.
    const bonesaw = pilots.find(p => p.seedRef === 'starter-pilot-bonesaw')
    const scrapper = mechs.find(m => m.seedRef === 'starter-mech-scrapper')
    expect(
      links.some(
        l => l.type === 'mech-to-pilot' && l.from.id === scrapper?.id && l.to.id === bonesaw?.id
      )
    ).toBe(true)
  })

  /**
   * A refusal part way (a dropped connection, a refused mech) must not leave
   * half a crew behind: "Try again" would then copy the whole crew a second
   * time beside the leftovers.
   */
  test('a refusal part way leaves nothing behind, so a retry copies the crew once', async () => {
    const real = units.create
    let mechs = 0
    units.create = ((type, data) =>
      type === 'mech' && ++mechs === 2
        ? Promise.reject(new Error('refused'))
        : real(type, data)) as typeof real
    try {
      await expect(copyStarterCrew(SHELF)).rejects.toThrow('refused')
    } finally {
      units.create = real
    }
    const state = useUnits.getState()
    expect(state.list('pilot')).toHaveLength(0)
    expect(state.list('mech')).toHaveLength(0)
    expect(state.list('crawler')).toHaveLength(0)
    expect(state.softLinks).toHaveLength(0)

    await copyStarterCrew(SHELF)
    expect(useUnits.getState().list('pilot')).toHaveLength(STARTER_PILOTS.length)
  })
})

describe('Quickstart crew — the six premade Pilots and Mechs of Crawler #279', () => {
  test('every pilot, mech and link strict-parses, on the Shelf', () => {
    for (const p of QUICKSTART_PILOTS) expect(() => PilotSchema.parse(p)).not.toThrow()
    for (const m of QUICKSTART_MECHS) expect(() => MechSchema.parse(m)).not.toThrow()
    for (const l of QUICKSTART_SOFT_LINKS) expect(() => SoftLinkSchema.parse(l)).not.toThrow()
    for (const e of [...QUICKSTART_PILOTS, ...QUICKSTART_MECHS]) expect(e.gameId).toBeNull()
  })

  test('one pilot of each core class, each with their sheet bio', () => {
    expect(QUICKSTART_PILOTS.map(p => p.classRef).sort()).toEqual([
      'engineer',
      'hacker',
      'hauler',
      'salvager',
      'scout',
      'soldier'
    ])
    for (const p of QUICKSTART_PILOTS) expect(p.description?.length ?? 0).toBeGreaterThan(0)
  })

  test('ids are unique, and collide with nothing in the Starter Set', () => {
    const ids = [
      ...QUICKSTART_PILOTS,
      ...QUICKSTART_MECHS,
      ...QUICKSTART_SOFT_LINKS,
      ...STARTER_PILOTS,
      ...STARTER_MECHS,
      ...STARTER_CRAWLERS,
      ...STARTER_SOFT_LINKS
    ].map(row => row.id)
    expect(new Set(ids).size).toBe(ids.length)
  })

  test('every class, ability, equipment, chassis, system and module ref resolves', () => {
    const classes = SalvageUnionReference.Classes.all()
    const abilities = SalvageUnionReference.Abilities.all()
    const equipment = SalvageUnionReference.Equipment.all()
    for (const p of QUICKSTART_PILOTS) {
      expect(slugExists(classes, p.classRef)).toBe(true)
      for (const a of p.abilities) expect(slugExists(abilities, a)).toBe(true)
      for (const e of p.equipment) expect(slugExists(equipment, e)).toBe(true)
    }
    for (const m of QUICKSTART_MECHS) {
      expect(resolveChassisRef(m.chassisRef)).toBeTruthy()
      for (const s of m.systems) expect(resolveSystemRef(s)).toBeTruthy()
      for (const mod of m.modules) expect(resolveModuleRef(mod)).toBeTruthy()
    }
  })

  // SP / EP / Heat as each premade mech's sheet prints them (Quickstart pp.20–40).
  const SHEET_MECH_STATS: Record<string, { sp: number; ep: number; heat: number }> = {
    'quickstart-mech-magpie': { sp: 15, ep: 12, heat: 10 },
    'quickstart-mech-spectrum': { sp: 17, ep: 11, heat: 3 },
    'quickstart-mech-atlas': { sp: 30, ep: 10, heat: 14 },
    'quickstart-mech-jackhammer': { sp: 18, ep: 7, heat: 13 },
    'quickstart-mech-mazona': { sp: 5, ep: 10, heat: 6 },
    'quickstart-mech-brawler': { sp: 25, ep: 10, heat: 14 }
  }

  test('every mech derives the SP / EP / Heat its sheet prints', () => {
    for (const m of QUICKSTART_MECHS) {
      const expected = SHEET_MECH_STATS[m.id]
      if (!expected) throw new Error(`no sheet stats declared for ${m.id}`)
      const chassis = resolveChassisRef(m.chassisRef)
      expect(mechMaxSP(m, chassis)).toBe(expected.sp)
      expect(mechMaxEP(m, chassis)).toBe(expected.ep)
      expect(mechMaxHeat(m, chassis)).toBe(expected.heat)
    }
  })

  test('every pilot derives the 12 HP / 6 AP its sheet prints', () => {
    for (const p of QUICKSTART_PILOTS) {
      const pilot = { ...p, crawlerTechLevel: resolveEffectiveCrawlerLevel(p, undefined) }
      expect(pilotMaxHP(pilot)).toBe(12)
      expect(pilotMaxAP(pilot)).toBe(6)
    }
  })

  test('each pilot flies exactly one mech, and every mech has its pilot', () => {
    expect(QUICKSTART_SOFT_LINKS).toHaveLength(QUICKSTART_PILOTS.length)
    const pilots = new Set(QUICKSTART_PILOTS.map(p => p.id))
    const mechs = new Set(QUICKSTART_MECHS.map(m => m.id))
    for (const l of QUICKSTART_SOFT_LINKS) {
      expect(l.type).toBe('mech-to-pilot')
      expect(mechs.has(l.from.id)).toBe(true)
      expect(pilots.has(l.to.id)).toBe(true)
    }
  })
})

describe('copyStarterCrew — the Quickstart crew', () => {
  beforeEach(resetStores)
  afterEach(resetStores)

  test('copies its six pilots and mechs, each pilot in their mech, and no crawler', async () => {
    const result = await copyStarterCrew(SHELF, 'quickstart')
    const state = useUnits.getState()
    expect(result).toEqual({
      builds: QUICKSTART_PILOTS.length + QUICKSTART_MECHS.length,
      links: QUICKSTART_SOFT_LINKS.length
    })
    expect(state.list('crawler')).toHaveLength(0)

    const twitch = state.list('pilot').find(p => p.seedRef === 'quickstart-pilot-twitch')
    const magpie = state.list('mech').find(m => m.seedRef === 'quickstart-mech-magpie')
    expect(
      state.softLinks.some(
        l => l.type === 'mech-to-pilot' && l.from.id === magpie?.id && l.to.id === twitch?.id
      )
    ).toBe(true)
  })
})
