/**
 * Blank create — the escape hatch that skips the wizard and ALL creation-rule
 * limits.
 *
 * `createBlank` builds a minimal create() payload through the EXISTING pure
 * form mappers (pilotFormState / mechFormState / crawlerFormState) and calls
 * the entity store's create() directly — the same persistence path
 * InstantiateFromPattern and merge-import already use. No WizShell, no rule
 * gates, no validation beyond the strict Zod parse in
 * replica/records.ts (prepareCreate).
 *
 * Seeds collect ONLY the Zod-required fields plus the optional escape-valve
 * picks (class / chassis / tech level) that would otherwise strand the user
 * until the corresponding sheet editor exists.
 */

import { moveTo } from 'game-domain/container'
import type { SheetKind } from 'game-domain/entityKinds'
import { SalvageUnionReference } from 'salvageunion-reference'
import { useUnits } from '../../replica/units'
import {
  crawlerFormToCreateInput,
  EMPTY_CRAWLER_FORM_STATE,
  EMPTY_SCRAP_POOL,
  seedDefaultCrawlerBays
} from './crawlerFormState'
import { EMPTY_MECH_FORM_STATE, mechFormToCreateInput } from './mechFormState'
import { EMPTY_PILOT_FORM_STATE, pilotFormToCreateInput } from './pilotFormState'

export type BlankPilotSeed = {
  name: string
  callsign: string
  /** Optional class ref (UNFILTERED — any class incl. specialisations). */
  classRef?: string
}

export type BlankMechSeed = {
  name: string
  /** Optional chassis slug ref (UNFILTERED — any Tech Level, no scrap cost). */
  chassisRef?: string
}

export type BlankCrawlerSeed = {
  name: string
  /** Optional Tech Level 1–6; defaults to 1 (Hamlet). */
  techLevel?: number
}

type BlankSeed = BlankPilotSeed | BlankMechSeed | BlankCrawlerSeed

/**
 * Where the new unit lands: the Game a create started from a Game's page names
 * (`?game=<id>`, ADR-052 §3); unset, the store decides.
 */
export type BlankWhere = { gameId?: string | undefined }

/** A create input filed under `gameId`'s Game, or left to the store. */
function inGame<I>(input: I, gameId: string | undefined): I {
  return gameId === undefined ? input : { ...input, ...moveTo({ kind: 'game', gameId }) }
}

/**
 * Creates a blank entity of the given kind and returns its id.
 *
 * replica/records.ts (prepareCreate) still strict-parses the record (Zod is the source of truth) —
 * but no creation-rule budget, tech-level filter, or scrap cost applies.
 */
export async function createBlank(
  kind: 'pilot',
  seed: BlankPilotSeed,
  where?: BlankWhere
): Promise<string>
export async function createBlank(
  kind: 'mech',
  seed: BlankMechSeed,
  where?: BlankWhere
): Promise<string>
export async function createBlank(
  kind: 'crawler',
  seed: BlankCrawlerSeed,
  where?: BlankWhere
): Promise<string>
export async function createBlank(
  kind: SheetKind,
  seed: BlankSeed,
  where: BlankWhere = {}
): Promise<string> {
  const store = useUnits.getState()

  if (kind === 'pilot') {
    const { name, callsign, classRef } = seed as BlankPilotSeed
    const created = await store.create(
      'pilot',
      inGame(
        pilotFormToCreateInput({
          ...EMPTY_PILOT_FORM_STATE,
          name,
          callsign,
          classId: classRef ?? ''
        }),
        where.gameId
      )
    )
    return created.id
  }

  if (kind === 'mech') {
    const { name, chassisRef } = seed as BlankMechSeed
    // Current SP/EP/Heat stay absent, so the sheet reads the derived maxima.
    const created = await store.create(
      'mech',
      inGame(
        mechFormToCreateInput({
          ...EMPTY_MECH_FORM_STATE,
          name,
          chassisName: chassisRef ?? ''
        }),
        where.gameId
      )
    )
    return created.id
  }

  const { name, techLevel } = seed as BlankCrawlerSeed
  const tl = clampTechLevel(techLevel ?? 1)
  // Bare stats for the level come straight from crawler-tech-levels.json via
  // the ORM; the default SRD bay set is seeded exactly like the wizard path.
  // No crawler type is picked — the schema reads absent `type` as untyped.
  const maxSP = SalvageUnionReference.CrawlerTechLevels.find(
    t => t.techLevel === tl
  )?.structurePoints
  const created = await store.create(
    'crawler',
    inGame(
      crawlerFormToCreateInput(
        {
          ...EMPTY_CRAWLER_FORM_STATE,
          name,
          techLevel: tl,
          scrapPool: { ...EMPTY_SCRAP_POOL }
        },
        {
          ...(maxSP !== undefined ? { maxSP } : {}),
          crawlerBays: seedDefaultCrawlerBays()
        }
      ),
      where.gameId
    )
  )
  return created.id
}

/** Clamp to a whole Tech Level 1–6 (defensive — the dialog offers 1–6 only). */
function clampTechLevel(tl: number): number {
  return Math.min(6, Math.max(1, Math.round(tl)))
}
