/**
 * Unit tests for lib/export/* utilities.
 *
 * Uses the real in-memory entityStore, signed in with the server commits
 * stubbed, so we exercise the full CRUD path without a real browser.
 *
 * Test matrix:
 *   - parseImportBundle: valid bundle, malformed JSON, wrong schemaVersion
 *   - buildExportBundle: round-trip with pilots + softLinks + containers
 *   - buildEntityExport: single entity + attached softLinks only
 *   - mergeImport: fresh ids, id-remap integrity, duplicate skip, dangling ref skip
 */

import { afterEach, beforeEach, describe, expect, test } from 'bun:test'
import { FIXTURE_NOW } from '../../../components/__tests__/fixtures'
import { resetStores } from '../../../replica/__tests__/resetStores'
import { withSignedInBackend } from '../../../replica/__tests__/signedInBackend'
import { useUnits } from '../../../replica/units'
import type { ExportBundle } from '../../schemas/exportBundle'
import { buildEntityExport, buildExportBundle } from '../buildExportBundle'
import { mergeImport } from '../mergeImport'
import { parseImportBundle } from '../parseImportBundle'

// Building and importing are writes, and only somebody signed in can write
// (ADR-034 as amended). See signedInBackend.ts.
withSignedInBackend()

// ---------------------------------------------------------------------------
// Test fixtures
// ---------------------------------------------------------------------------

const basePilotInput = {
  schemaVersion: 1 as const,
  name: 'Test Pilot',
  callsign: 'TP',
  classRef: 'scavenger',
  abilities: [],
  equipment: [],
  motto: '',
  keepsake: '',
  appearance: '',
  background: '',
  conditions: []
}

const baseMechInput = {
  schemaVersion: 1 as const,
  name: 'Test Mech',
  chassisRef: 'iron-mongrel',
  systems: [],
  modules: [],
  cargoLots: [],
  conditions: []
}

const baseCrawlerInput = {
  schemaVersion: 1 as const,
  name: 'Test Crawler',
  techLevel: 1,
  systems: []
}

// ---------------------------------------------------------------------------
// Reset helpers
// ---------------------------------------------------------------------------

beforeEach(resetStores)
afterEach(resetStores)

// ---------------------------------------------------------------------------
// parseImportBundle
// ---------------------------------------------------------------------------

describe('parseImportBundle', () => {
  test('accepts a valid minimal bundle', () => {
    const bundle: ExportBundle = {
      schemaVersion: 2,
      exportedAt: FIXTURE_NOW,
      entities: { pilots: [], mechs: [], crawlers: [], npcs: [] },
      softLinks: [],
      mechPatterns: [],
      encounterNpcs: []
    }
    const result = parseImportBundle(JSON.stringify(bundle))
    expect(result.schemaVersion).toBe(2)
    expect(result.entities.pilots).toEqual([])
  })

  test('rejects malformed JSON', () => {
    expect(() => parseImportBundle('{not json')).toThrow('That isn’t a SalvageUnion.io backup.')
  })

  test('rejects a schemaVersion 1 bundle', () => {
    const v1Bundle = {
      schemaVersion: 1,
      exportedAt: FIXTURE_NOW,
      entities: { pilots: [], mechs: [], crawlers: [] },
      softLinks: []
    }
    expect(() => parseImportBundle(JSON.stringify(v1Bundle))).toThrow(
      'That backup is too old to read.'
    )
  })

  test('rejects bundle with wrong schemaVersion', () => {
    const badBundle = {
      schemaVersion: 99,
      exportedAt: FIXTURE_NOW,
      entities: { pilots: [], mechs: [], crawlers: [] },
      softLinks: [],
      mechPatterns: [],
      encounterNpcs: []
    }
    expect(() => parseImportBundle(JSON.stringify(badBundle))).toThrow('from a newer version')
  })

  test('a v2 bundle carrying a `workspaces` key parses, and the key is dropped', () => {
    const withWorkspaces = {
      schemaVersion: 2,
      exportedAt: FIXTURE_NOW,
      entities: { pilots: [], mechs: [], crawlers: [] },
      workspaces: [],
      softLinks: []
    }
    const result = parseImportBundle(JSON.stringify(withWorkspaces))
    expect('workspaces' in result).toBe(false)
  })

  test('rejects bundle missing required fields', () => {
    const incomplete = { schemaVersion: 2, exportedAt: FIXTURE_NOW }
    expect(() => parseImportBundle(JSON.stringify(incomplete))).toThrow(
      'That isn’t a SalvageUnion.io backup.'
    )
  })

  test('any other file gets one sentence saying which to choose, never code (UX audit 48)', () => {
    for (const file of [{ hello: 1 }, [], 'words', { exportedAt: FIXTURE_NOW, pilots: [] }]) {
      try {
        parseImportBundle(JSON.stringify(file))
        throw new Error('read')
      } catch (error) {
        const { message } = error as Error
        expect(message).toContain('salvageunion-backup')
        expect(message).not.toMatch(/[{}[\]]/)
      }
    }
  })
})

// ---------------------------------------------------------------------------
// buildExportBundle — round-trip
// ---------------------------------------------------------------------------

describe('buildExportBundle', () => {
  test('round-trip: build then parse yields valid bundle', async () => {
    const entityStore = useUnits.getState()

    await entityStore.hydrate('pilot')
    await entityStore.create('pilot', basePilotInput)

    const bundle = await buildExportBundle(entityStore)

    expect(bundle.schemaVersion).toBe(2)
    expect(bundle.entities.pilots).toHaveLength(1)
    expect(bundle.entities.pilots[0]?.name).toBe('Test Pilot')
    expect(bundle.entities.mechs).toHaveLength(0)
    expect(bundle.softLinks).toHaveLength(0)

    // Must be parseable again
    const reparsed = parseImportBundle(JSON.stringify(bundle))
    expect(reparsed.entities.pilots[0]?.name).toBe('Test Pilot')
  })

  test('includes softLinks and containers in a full backup', async () => {
    const entityStore = useUnits.getState()

    await entityStore.hydrate('pilot')
    const pilot = await entityStore.create('pilot', {
      ...basePilotInput,
      gameId: 'game-alpha'
    })

    await entityStore.hydrate('mech')
    const mech = await entityStore.create('mech', { ...baseMechInput, gameId: 'game-alpha' })

    await entityStore.hydrate('softLink')
    await entityStore.create('softLink', {
      from: { type: 'mech', id: mech.id },
      to: { type: 'pilot', id: pilot.id },
      type: 'mech-to-pilot'
    })

    const bundle = await buildExportBundle(entityStore)

    expect(bundle.entities.pilots).toHaveLength(1)
    expect(bundle.entities.pilots[0]?.gameId).toBe('game-alpha')
    expect(bundle.entities.mechs).toHaveLength(1)
    expect(bundle.softLinks).toHaveLength(1)
    expect(bundle.softLinks[0]?.from.id).toBe(mech.id)
  })
})

// ---------------------------------------------------------------------------
// buildEntityExport — single entity
// ---------------------------------------------------------------------------

describe('buildEntityExport', () => {
  test('exports the target pilot, the Mech they fly, and the softLinks that touch the pilot', async () => {
    const entityStore = useUnits.getState()

    await entityStore.hydrate('pilot')
    const pilotA = await entityStore.create('pilot', { ...basePilotInput, name: 'Pilot A' })
    const pilotB = await entityStore.create('pilot', { ...basePilotInput, name: 'Pilot B' })

    await entityStore.hydrate('mech')
    const mech = await entityStore.create('mech', baseMechInput)

    await entityStore.hydrate('softLink')
    // Link: mech → pilotA (attached to pilotA)
    await entityStore.create('softLink', {
      from: { type: 'mech', id: mech.id },
      to: { type: 'pilot', id: pilotA.id },
      type: 'mech-to-pilot'
    })
    // Link: pilotB → crawler (not attached to pilotA)
    await entityStore.hydrate('crawler')
    const crawler = await entityStore.create('crawler', baseCrawlerInput)
    await entityStore.create('softLink', {
      from: { type: 'pilot', id: pilotB.id },
      to: { type: 'crawler', id: crawler.id },
      type: 'pilot-to-crawler'
    })

    const bundle = await buildEntityExport('pilot', pilotA.id, entityStore)

    expect(bundle.entities.pilots).toHaveLength(1)
    expect(bundle.entities.pilots[0]?.id).toBe(pilotA.id)
    // The Mech assigned to them comes with them (r6 E17).
    expect(bundle.entities.mechs.map(m => m.id)).toEqual([mech.id])
    expect(bundle.entities.crawlers).toHaveLength(0)
    // Only the link touching pilotA
    expect(bundle.softLinks).toHaveLength(1)
    expect(bundle.softLinks[0]?.to.id).toBe(pilotA.id)
  })

  test('returns empty entities array when id not found', async () => {
    const entityStore = useUnits.getState()
    const bundle = await buildEntityExport('pilot', 'nonexistent-id', entityStore)
    expect(bundle.entities.pilots).toHaveLength(0)
  })
})

// ---------------------------------------------------------------------------
// mergeImport — round-trip + id integrity
// ---------------------------------------------------------------------------

describe('mergeImport — round-trip', () => {
  test('importing into empty store creates all entities with fresh ids', async () => {
    // Build source store with one pilot, one mech, one link.
    const sourceEntityStore = useUnits.getState()

    await sourceEntityStore.hydrate('pilot')
    const pilot = await sourceEntityStore.create('pilot', {
      ...basePilotInput,
      gameId: 'game-alpha'
    })

    await sourceEntityStore.hydrate('mech')
    const mech = await sourceEntityStore.create('mech', {
      ...baseMechInput,
      // The same container as the pilot: a link may not straddle two (ADR-037).
      gameId: 'game-alpha'
    })

    await sourceEntityStore.hydrate('softLink')
    await sourceEntityStore.create('softLink', {
      from: { type: 'mech', id: mech.id },
      to: { type: 'pilot', id: pilot.id },
      type: 'mech-to-pilot'
    })

    const bundle = await buildExportBundle(sourceEntityStore)

    // ---- empty every store to simulate a fresh target account ----
    resetStores()

    const targetEntityStore = useUnits.getState()

    const summary = await mergeImport(bundle, targetEntityStore)

    expect(summary.created.pilots).toBe(1)
    expect(summary.created.mechs).toBe(1)
    expect(summary.created.softLinks).toBe(1)
    expect(summary.skippedDuplicates).toBe(0)

    // Verify against the store's state after the import.
    const verifyEntityStore = useUnits.getState()

    const importedPilots = verifyEntityStore.list('pilot')
    const importedMechs = verifyEntityStore.list('mech')
    const importedLinks = verifyEntityStore.list('softLink')

    expect(importedPilots).toHaveLength(1)
    expect(importedPilots[0]?.name).toBe('Test Pilot')
    // Fresh id — must differ from source
    expect(importedPilots[0]?.id).not.toBe(pilot.id)

    expect(importedMechs).toHaveLength(1)
    expect(importedMechs[0]?.id).not.toBe(mech.id)

    // The source pilot was in a Game; the import lands it on the Shelf, because
    // Game membership comes from the server rather than from a file.
    expect(importedPilots[0]?.gameId).toBeNull()

    // SoftLink must reference the new pilot and mech ids.
    const importedLink = importedLinks[0]
    expect(importedLink?.from.id).toBe(importedMechs[0]?.id)
    expect(importedLink?.to.id).toBe(importedPilots[0]?.id)
    // No dangling refs
    expect(importedLink?.from.id).not.toBe(mech.id)
    expect(importedLink?.to.id).not.toBe(pilot.id)
  })

  test('id-remap integrity: no dangling softLink refs after import', async () => {
    const sourceEntityStore = useUnits.getState()

    await sourceEntityStore.hydrate('pilot')
    const p1 = await sourceEntityStore.create('pilot', { ...basePilotInput, name: 'P1' })
    const p2 = await sourceEntityStore.create('pilot', { ...basePilotInput, name: 'P2' })

    await sourceEntityStore.hydrate('mech')
    const m = await sourceEntityStore.create('mech', baseMechInput)

    await sourceEntityStore.hydrate('softLink')
    await sourceEntityStore.create('softLink', {
      from: { type: 'mech', id: m.id },
      to: { type: 'pilot', id: p1.id },
      type: 'mech-to-pilot'
    })
    await sourceEntityStore.create('softLink', {
      from: { type: 'pilot', id: p2.id },
      to: { type: 'crawler', id: 'imaginary-crawler-id' }, // dangling — not in bundle
      type: 'pilot-to-crawler'
    })

    // Build bundle — note imaginary-crawler-id is NOT in entities.crawlers
    const bundle = await buildExportBundle(sourceEntityStore)

    resetStores()

    const targetEntityStore = useUnits.getState()

    const summary = await mergeImport(bundle, targetEntityStore)

    // The dangling link (imaginary-crawler-id not in idMap) should be skipped.
    expect(summary.created.softLinks).toBe(1)

    // Verify all imported link ids are valid
    const verifyStore = useUnits.getState()

    const pilots = verifyStore.list('pilot')
    const mechs = verifyStore.list('mech')
    const links = verifyStore.list('softLink')
    const pilotIds = new Set(pilots.map(p => p.id))
    const mechIds = new Set(mechs.map(m => m.id))

    expect(links).toHaveLength(1)
    const link = links[0]
    if (!link) throw new Error('expected an imported soft link')
    // from must be a known mech id
    expect(mechIds.has(link.from.id)).toBe(true)
    // to must be a known pilot id
    expect(pilotIds.has(link.to.id)).toBe(true)
  })

  test('does not overwrite existing entities — skips duplicates', async () => {
    const entityStore = useUnits.getState()

    await entityStore.hydrate('pilot')
    const existingPilot = await entityStore.create('pilot', {
      ...basePilotInput,
      name: 'Existing Pilot'
    })

    // Build a bundle that contains the same pilot id.
    const bundle: ExportBundle = {
      schemaVersion: 2,
      exportedAt: FIXTURE_NOW,
      entities: {
        pilots: [existingPilot],
        mechs: [],
        crawlers: [],
        npcs: []
      },
      softLinks: [],
      mechPatterns: [],
      encounterNpcs: []
    }

    const summary = await mergeImport(bundle, entityStore)

    // Should be skipped, not created again.
    expect(summary.created.pilots).toBe(0)
    expect(summary.skippedDuplicates).toBe(1)

    // Only one pilot should exist.
    expect(useUnits.getState().list('pilot')).toHaveLength(1)
  })

  test('a unit deleted from the account comes back when its backup is imported', async () => {
    const entityStore = useUnits.getState()

    await entityStore.hydrate('pilot')
    const pilot = await entityStore.create('pilot', { ...basePilotInput, name: 'Backed Up' })
    const bundle = await buildExportBundle(entityStore)

    await entityStore.delete('pilot', pilot.id)
    expect(useUnits.getState().list('pilot')).toHaveLength(0)

    const summary = await mergeImport(bundle, useUnits.getState())

    expect(summary.skippedDuplicates).toBe(0)
    expect(summary.created.pilots).toBe(1)
    const back = useUnits.getState().list('pilot')
    expect(back).toHaveLength(1)
    expect(back[0]?.name).toBe('Backed Up')
    // A copy: fresh id, never the deleted unit's own.
    expect(back[0]?.id).not.toBe(pilot.id)
  })
})

// ---------------------------------------------------------------------------
// mergeImport — summary.remappedLinks counter
// ---------------------------------------------------------------------------

describe('mergeImport — remappedLinks counter', () => {
  test('increments remappedLinks when a link endpoint id is remapped', async () => {
    const sourceEntityStore = useUnits.getState()

    await sourceEntityStore.hydrate('pilot')
    const pilot = await sourceEntityStore.create('pilot', basePilotInput)

    await sourceEntityStore.hydrate('mech')
    const mech = await sourceEntityStore.create('mech', baseMechInput)

    await sourceEntityStore.hydrate('softLink')
    await sourceEntityStore.create('softLink', {
      from: { type: 'mech', id: mech.id },
      to: { type: 'pilot', id: pilot.id },
      type: 'mech-to-pilot'
    })

    const bundle = await buildExportBundle(sourceEntityStore)

    resetStores()

    const targetEntityStore = useUnits.getState()

    const summary = await mergeImport(bundle, targetEntityStore)

    // Ids are always remapped when importing into a fresh store.
    expect(summary.remappedLinks).toBe(1)
  })
})
