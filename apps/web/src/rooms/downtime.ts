import type { DowntimeClaim } from 'game-domain/ops/downtimeStep'
import {
  downtimeClaimOpId,
  downtimeScrapOpId,
  downtimeStepOpId
} from 'game-domain/ops/downtimeStep'
import {
  CRAFT_STEP_NAME,
  currentDowntimeStep,
  downtimeGuideSteps,
  downtimeStepCount,
  isTallyStep,
  isUpkeepStep,
  TALLY_STEP_NAME,
  UPKEEP_STEP_NAME
} from 'game-domain/rules/downtime'
import type { ScrapByTl } from 'game-domain/rules/tallyScrap'
import { scrapCount, scrapMove } from 'game-domain/rules/tallyScrap'
import type { CargoLot } from 'game-domain/schemas/cargoLot'
import type { ScrapPool } from 'game-domain/schemas/crawler'
import type { GameStore, UnitRow } from './game/store'
import type { GameUnits } from './game/units'
import { BatchRefused } from './game/units'
import type { OpInput } from './ops'
import { RoomRefusal } from './refusal'

/**
 * A Downtime's rules: a Game's (`game/play.ts`)
 * or a solo pilot's (`account/soloPlay.ts`), each keeping its running state
 * where it keeps it (`DowntimePlace`). Who may act is the caller's to check.
 *
 * A step a pilot takes is an op with a stable id (`downtimeStepOpId`, named
 * by the run's `runId`; ADR-063 §6): applying it twice is a no-op, and
 * `doneSteps` reads the steps back off those ops. The Upkeep and the Nanites
 * are crawler ops named the same way (`downtimeClaimOpId`), so `claimed`
 * reads them back too.
 */

export type Running = {
  /** Names this Downtime, so its step ops are its own. */
  runId: string
  stepIndex: number
  startedAt: number
  /** Claims a Downtime running at 4.5.33's deploy made under the old flags, before they were ops. */
  legacyClaims: DowntimeClaim[]
}

/** Where a Downtime is kept: its running state, null when none runs, and the write that replaces it. */
export type DowntimePlace = {
  running(): Running | null
  write(next: Running | null): void
}

/**
 * Begin at the first step; true when this began one. Already running, a no-op
 * (false): a second press must not charge upkeep twice, nor count twice.
 */
export function beginDowntime(place: DowntimePlace, runId: string, at: number): boolean {
  if (place.running() !== null) return false
  place.write({ runId, stepIndex: 0, startedAt: at, legacyClaims: [] })
  return true
}

/**
 * Put the Downtime on a step, held to the guide's: the next one, or any (the
 * Mediator's Back). A move never re-opens upkeep.
 */
export function moveDowntime(place: DowntimePlace, next: (running: Running) => number): void {
  const running = requireRunning(place)
  const { index: stepIndex, count } = currentDowntimeStep(Math.trunc(next(running)))
  if (count === 0) throw new Error('The Crawler Downtime guide has no steps')
  if (stepIndex === running.stepIndex) return
  place.write({ ...running, stepIndex })
}

/** The ways a Downtime's Upkeep is settled: one of them, once (p.218). */
const SETTLES_UPKEEP: readonly DowntimeClaim[] = ['upkeep', 'deterioration', 'deterioration-bay']

const UNPAID = {
  inStep: isUpkeepStep,
  refusal: `Unpaid Upkeep is rolled for in the ${UPKEEP_STEP_NAME} step`
}

/** The step each claim is made in, and the words for one made outside it. */
const CLAIM_STEP: Record<
  DowntimeClaim,
  { inStep: (stepIndex: number) => boolean; refusal: string }
> = {
  upkeep: { inStep: isUpkeepStep, refusal: `Upkeep is paid in the ${UPKEEP_STEP_NAME} step` },
  deterioration: UNPAID,
  'deterioration-bay': UNPAID,
  'owed-bay': UNPAID,
  nanites: {
    inStep: stepIndex => downtimeGuideSteps()[stepIndex]?.name === CRAFT_STEP_NAME,
    refusal: `Nanites are processed in the ${CRAFT_STEP_NAME} step`
  },
  // Craft · Trade is open through the whole Downtime.
  research: { inStep: () => true, refusal: '' }
}

/**
 * Make one of a Downtime's claims (`DowntimeClaim`): in its own step, once per Downtime.
 * `op` is the crawler's change under the run's stable id (`downtimeClaimOpId`),
 * applied with the claim in one write, so a claim never stands without its
 * Scrap; a second press applies nothing. True when this call applied it, or
 * (research) when the same claim is asked again.
 */
export function claimInStep(
  room: { store: GameStore; units: GameUnits; place: DowntimePlace },
  claim: DowntimeClaim,
  op: OpInput,
  author: string,
  crawler: UnitRow
): boolean {
  const { store, units, place } = room
  const running = requireRunning(place)
  const rule = CLAIM_STEP[claim]
  if (!rule.inStep(running.stepIndex)) throw new RoomRefusal(rule.refusal)
  if (op.id !== downtimeClaimOpId(running.runId, claim) || op.unitId !== crawler.id) {
    throw new RoomRefusal('That is not this Downtime’s crawler')
  }
  // Research's is asked again, under the time it was made at, by the tab that heard no answer.
  const kept = store.op(op.id)
  if (claim === 'research' && kept?.state === 'applied' && kept.at === op.at) return true
  if (claimed(store, running, claim) || kept !== null) return false
  // Upkeep is paid or rolled for, never both (p.218).
  const settles = SETTLES_UPKEEP.includes(claim)
  if (settles && SETTLES_UPKEEP.some(other => claimed(store, running, other))) return false
  if (claim === 'owed-bay' && !claimed(store, running, 'deterioration-bay')) return false
  try {
    units.applyTo(crawler, op, author)
  } catch (error) {
    if (error instanceof BatchRefused)
      throw new RoomRefusal(
        error.result.reason === 'conflict'
          ? 'The crawler changed a moment ago: try that again'
          : 'The crawler could not take that'
      )
    throw error
  }
  return true
}

/** What the running Downtime's claims come to, as its readers are told. */
export type ClaimState = {
  /** The Upkeep is settled: paid, or rolled for when `deteriorated`. */
  upkeepSpent: boolean
  deteriorated?: true
  /** The roll left a Bay to pick (p.219), and nobody has picked it. */
  bayOwed?: true
  /** With one owed: the places of the Bays already Damaged when the roll was made. */
  damagedBefore?: number[]
  /** The Research Engineer's craft is made (p.216). */
  researched?: true
}

export function claimState(store: GameStore, running: Running): ClaimState {
  const made = (claim: DowntimeClaim) => claimed(store, running, claim)
  const bay = made('deterioration-bay')
  const deteriorated = bay || made('deterioration')
  return {
    upkeepSpent: deteriorated || made('upkeep'),
    ...(deteriorated ? { deteriorated: true } : {}),
    ...(bay && !made('owed-bay') ? { bayOwed: true, ...damagedBefore(store, running) } : {}),
    ...(made('research') ? { researched: true } : {})
  }
}

/** The Bays Damaged as the roll that owes one was made: its op carries them as they stood. */
function damagedBefore(store: GameStore, running: Running): Pick<ClaimState, 'damagedBefore'> {
  const bays = store.op(downtimeClaimOpId(running.runId, 'deterioration-bay'))?.patch.crawlerBays
  if (!Array.isArray(bays)) return {}
  return {
    damagedBefore: bays.flatMap((bay: { condition?: string }, at) =>
      bay.condition === 'damaged' ? [at] : []
    )
  }
}

/** Whether the running Downtime has made `claim`: its crawler op landed (or an old flag says so). */
function claimed(store: GameStore, running: Running, claim: DowntimeClaim): boolean {
  if (running.legacyClaims.includes(claim)) return true
  return store.op(downtimeClaimOpId(running.runId, claim))?.state === 'applied'
}

/**
 * Tally Salvage (Core Book p.227, r6 D1): move the Scrap a pilot carries, in
 * their inventory and their mech's Cargo, into the crawler's pool, and take
 * the step for them, in one write. The room builds every patch from the
 * bodies it holds, so nobody but the move itself writes the crawler here.
 * Once per run and pilot (`downtimeScrapOpId`): the Scrap moved, or null
 * when it had been (or there was none, which is refused in words).
 */
export function moveScrapInStep(
  room: { store: GameStore; units: GameUnits; place: DowntimePlace },
  units: { pilot: UnitRow; mech: UnitRow | null; crawler: UnitRow },
  author: string,
  at: number
): ScrapByTl | null {
  const { store, place } = room
  const { pilot, mech, crawler } = units
  const running = requireRunning(place)
  if (!isTallyStep(running.stepIndex)) {
    throw new RoomRefusal(`Scrap is moved in the ${TALLY_STEP_NAME} step`)
  }
  const id = downtimeScrapOpId(running.runId, pilot.id)
  if (store.op(id) !== null) return null
  const move = scrapMove(
    pilot.body as { genericInventory?: { name: string; qty?: number }[] },
    mech === null ? null : (mech.body as { cargoLots?: CargoLot[] }),
    crawler.body as { scrapPool?: ScrapPool }
  )
  if (scrapCount(move.moved) === 0) throw new RoomRefusal('There is no Scrap to move')
  const op = (unit: UnitRow, opId: string, patch: Record<string, unknown>) => ({
    id: opId,
    unitId: unit.id,
    baseSeq: unit.headSeq,
    at,
    kind: 'transaction' as const,
    source: 'downtime',
    patch
  })
  const step = downtimeStepOpId(running.runId, pilot.id, running.stepIndex)
  try {
    room.units.applyTo(crawler, op(crawler, id, move.crawlerPatch), author)
    let pilotRow = store.unit(pilot.id) ?? pilot
    if (move.pilotPatch !== null) {
      room.units.applyTo(pilotRow, op(pilotRow, `${id}:pilot`, move.pilotPatch), author)
      pilotRow = store.unit(pilot.id) ?? pilotRow
    }
    if (mech !== null && move.mechPatch !== null) {
      room.units.applyTo(mech, op(mech, `${id}:mech`, move.mechPatch), author)
    }
    // The move takes the step: one press, not two.
    if (store.op(step) === null) room.units.applyTo(pilotRow, op(pilotRow, step, {}), author)
  } catch (error) {
    if (error instanceof BatchRefused) throw new RoomRefusal('The crawler could not take that')
    throw error
  }
  return move.moved
}

/** The pilots whose Scrap the running Downtime has moved to the crawler (r6 D1). */
export function scrapMoved(store: GameStore, runId: string, pilotIds: readonly string[]): string[] {
  return pilotIds.filter(p => store.op(downtimeScrapOpId(runId, p))?.state === 'applied')
}

function requireRunning(place: DowntimePlace): Running {
  const running = place.running()
  if (running === null) throw new RoomRefusal('Downtime is not running')
  return running
}

/** The steps `pilotId` has taken in the run `runId`: its step ops that landed. */
export function doneSteps(store: GameStore, runId: string, pilotId: string): number[] {
  const steps: number[] = []
  for (let step = 0; step < downtimeStepCount(); step++) {
    if (store.op(downtimeStepOpId(runId, pilotId, step))?.state === 'applied') steps.push(step)
  }
  return steps
}
