import type { EntityKind, EntityTable } from 'game-domain/entityKinds'
import { conflictingLinks, sameLink } from 'game-domain/links/linkRules'
import type { EncounterNpc } from 'game-domain/schemas/encounterNpc'
import type { MechPattern } from 'game-domain/schemas/pattern'
import type { EncounterNpcCreateInput, MechPatternCreateInput } from '../../replica/collections'
import { usePatterns, useTray } from '../../replica/collections'
import { RoomDeclined } from '../../replica/roomSocket'
import type { CreateInput, EntityForType, EntityType } from '../../replica/types'
import { DEFECT_REFUSAL } from '../../rooms/refusal'
import { LinkRefused } from '../links/linkRefused'
import type { ExportBundle } from '../schemas/exportBundle'

/**
 * Minimal create-only store interface required by mergeImport.
 * The real entityStore satisfies this.
 */
type MergeEntityStore = {
  /** Resolves once the type's rows have arrived from the server. */
  hydrate: (type: EntityType) => Promise<void>
  list: <T extends EntityType>(type: T) => EntityForType<T>[]
  create: <T extends EntityType>(type: T, input: CreateInput<T>) => Promise<EntityForType<T>>
}

/**
 * Minimal pattern store for import. Patterns are not in entityStore — they have
 * their own Zustand store; tests may pass a double.
 *
 * `hydrate` is part of the contract, not a convenience. These stores list
 * synchronously from memory, so deduping before the account's rows have
 * arrived would let an import create a second copy of every pattern the user
 * already has.
 */
type MergePatternStore = {
  hydrate: () => Promise<void>
  list: () => MechPattern[]
  create: (input: MechPatternCreateInput) => Promise<MechPattern>
}

/**
 * Minimal encounter-NPC store for import. Like patterns, encounterNpcs are not
 * in entityStore but have their own store; tests may pass a double. Same
 * hydrate-before-list contract as above.
 */
type MergeEncounterNpcStore = {
  hydrate: () => Promise<void>
  list: () => EncounterNpc[]
  create: (input: EncounterNpcCreateInput) => Promise<EncounterNpc>
}

export type MergeSummary = {
  created: {
    pilots: number
    mechs: number
    crawlers: number
    npcs: number
    softLinks: number
    mechPatterns: number
    encounterNpcs: number
  }
  remappedLinks: number
  skippedDuplicates: number
  /** Links not put back: an end is assigned elsewhere now, or the two are in different places. */
  linksLeft: number
  /** The first sheet it added (pilot, mech or crawler), for the toast's Open (r5 C12). */
  first?: { type: 'pilot' | 'mech' | 'crawler'; id: string; name: string }
}

/**
 * mergeImport — import an ExportBundle into the local store.
 *
 * An import is a **copy**, and a copy is a new thing: every entity comes in
 * under a fresh UUID, never the one in the file. That is what keeps a bundle
 * shared between two people from putting the same id in two accounts — where
 * the server addresses rows by `appId`, resolves a duplicate to the oldest, and
 * so refuses the later holder's writes as somebody else's. `seedRef` is dropped along the
 * way for the same reason it exists — it records that a row was spawned from a
 * built-in template *on this device*, and an imported row was not; carrying it
 * across would make someone else's starter pilot read as your own seeded one
 * and quietly suppress the Starter Set offer.
 *
 * Strategy:
 *   1. Hydrate current store state so we know which ids already exist.
 *   2. Assign FRESH UUIDs to every entity in the bundle.
 *   3. Build an old-id → new-id map.
 *   4. Remap softLink.from.id / softLink.to.id through the map.
 *   5. Create each remapped entity via store.create() (NEVER overwrite).
 *
 * Every imported entity lands on the importer's **Shelf** (ADR-030 §2).
 * Game membership is granted by the server, not carried in a file, so a bundle
 * naming a Game the importer does not belong to would otherwise drop its
 * entities into a container they can never open. This is the same instinct the
 * old workspace remapping had — drop references that mean nothing here — with
 * the Shelf as the one container every account is guaranteed to have.
 *
 * Entities whose old id already exists in the store are skipped (counted in
 * skippedDuplicates). Soft links that reference an id not present in the
 * id-map (because the endpoint was skipped or absent from the bundle) are
 * also skipped to avoid dangling refs.
 *
 * Returns a MergeSummary with created counts and remap stats.
 */
export async function mergeImport(
  bundle: ExportBundle,
  entityStore: MergeEntityStore,
  // Patterns and encounter NPCs go through their stores, like
  // pilots/mechs/crawlers below: a write that bypasses the store never
  // reaches the server of record, and leaves this tab's in-memory lists
  // showing the pre-import rows until a reload.
  patternStore: MergePatternStore = usePatterns.getState(),
  encounterNpcStore: MergeEncounterNpcStore = useTray.getState()
): Promise<MergeSummary> {
  // The duplicate check below runs against the account's rows, so they have
  // to have arrived first.
  await Promise.all([
    entityStore.hydrate('pilot'),
    entityStore.hydrate('mech'),
    entityStore.hydrate('crawler'),
    entityStore.hydrate('npc'),
    entityStore.hydrate('softLink')
  ])

  const existingSoftLinkIds = new Set(entityStore.list('softLink').map(l => l.id))

  /** old id → new id for every entity that will be created */
  const idMap = new Map<string, string>()

  const summary: MergeSummary = {
    created: {
      pilots: 0,
      mechs: 0,
      crawlers: 0,
      npcs: 0,
      softLinks: 0,
      mechPatterns: 0,
      encounterNpcs: 0
    },
    remappedLinks: 0,
    skippedDuplicates: 0,
    linksLeft: 0
  }

  /**
   * Copies one kind of entity in: a fresh id, on the Shelf, `seedRef` dropped
   * (see above). An id the account already holds is skipped, not overwritten,
   * and maps to itself so links to it still resolve.
   */
  async function importKind<T extends EntityKind>(
    type: T,
    records: EntityForType<T>[],
    countKey: EntityTable
  ): Promise<void> {
    const existing = new Set(entityStore.list(type).map(e => e.id))
    for (const record of records) {
      if (existing.has(record.id)) {
        summary.skippedDuplicates++
        idMap.set(record.id, record.id)
        continue
      }
      const { id: _id, createdAt: _ca, updatedAt: _ua, gameId: _g, ...rest } = record
      if ('seedRef' in rest) delete rest.seedRef
      const created = await entityStore.create(type, { ...rest, gameId: null } as CreateInput<T>)
      idMap.set(record.id, created.id)
      summary.created[countKey]++
      if (!summary.first && (type === 'pilot' || type === 'mech' || type === 'crawler'))
        summary.first = { type, id: created.id, name: String(created.name ?? '') }
    }
  }

  await importKind('pilot', bundle.entities.pilots, 'pilots')
  await importKind('mech', bundle.entities.mechs, 'mechs')
  await importKind('crawler', bundle.entities.crawlers, 'crawlers')
  // Built NPCs (ADR-044) — a copy, like the rest: fresh id, on the Shelf.
  await importKind('npc', bundle.entities.npcs, 'npcs')

  // SoftLinks — remap from/to through idMap; skip if endpoint missing.
  for (const link of bundle.softLinks) {
    if (existingSoftLinkIds.has(link.id)) {
      summary.skippedDuplicates++
      continue
    }

    const newFromId = idMap.get(link.from.id)
    const newToId = idMap.get(link.to.id)

    if (newFromId === undefined || newToId === undefined) {
      // Endpoint not in the bundle or was skipped — skip link to avoid dangling ref.
      continue
    }

    // Drawn again since the backup, or put back by an earlier import: the id is new, the link is not.
    const ends = { ...link, from: { ...link.from, id: newFromId }, to: { ...link.to, id: newToId } }
    const held = entityStore.list('softLink')
    if (held.some(l => sameLink(l, ends))) {
      summary.skippedDuplicates++
      continue
    }
    // One of its ends is assigned elsewhere now, and that stays.
    if (conflictingLinks(held, ends).length > 0) {
      summary.linksLeft++
      continue
    }

    const wasRemapped = newFromId !== link.from.id || newToId !== link.to.id
    if (wasRemapped) summary.remappedLinks++

    const { id: _id, createdAt: _ca, ...rest } = ends
    try {
      await entityStore.create('softLink', rest)
    } catch (error) {
      // Its ends are in different places now (a copy is on the Shelf, the other in a Campaign),
      // or the Campaign's room says no: the rest of the backup still comes in.
      const refused =
        error instanceof LinkRefused ||
        (error instanceof RoomDeclined && error.message !== DEFECT_REFUSAL)
      if (refused) {
        summary.linksLeft++
        continue
      }
      throw error
    }
    summary.created.softLinks++
  }

  // Mech patterns — fresh UUIDs, exact-id dedupe (same policy as entities).
  // Patterns reference no other bundle entities, so no remapping needed.
  await patternStore.hydrate()
  const existingPatternIds = new Set(patternStore.list().map(p => p.id))
  for (const pattern of bundle.mechPatterns) {
    if (existingPatternIds.has(pattern.id)) {
      summary.skippedDuplicates++
      continue
    }
    const { id: _id, createdAt: _ca, ...rest } = pattern
    await patternStore.create(rest)
    summary.created.mechPatterns++
  }

  // Encounter NPCs — fresh UUIDs, exact-id dedupe (same policy as entities).
  // Container handling matches pilot/mech/crawler: everything lands on the
  // Shelf.
  await encounterNpcStore.hydrate()
  const existingEncounterNpcIds = new Set(encounterNpcStore.list().map(n => n.id))
  for (const npc of bundle.encounterNpcs) {
    if (existingEncounterNpcIds.has(npc.id)) {
      summary.skippedDuplicates++
      continue
    }
    const { id: _id, createdAt: _ca, updatedAt: _ua, gameId: _g, ...rest } = npc

    await encounterNpcStore.create({
      ...rest,
      gameId: null
    })
    summary.created.encounterNpcs++
  }

  return summary
}
