import {
  isPilotDead,
  mechMaxEPParts,
  mechMaxHeatParts,
  mechMaxSPParts,
  pilotMaxAPParts,
  pilotMaxHPParts,
  resolveChassisRef,
  resolveGauge,
  resolveModuleRef,
  resolveSystemRef
} from 'salvageunion-reference/rules'
import { resolveEffectiveCrawlerLevel } from '../crawlerLevel'
import { slugOfCopy } from '../itemCopies'
import type { ReactorCondition } from '../mechConditions'
import { hasCondition } from '../mechConditions'
import type { Crawler } from '../schemas/crawler'
import type { Mech } from '../schemas/mech'
import type { Pilot } from '../schemas/pilot'
import { pilotingContext } from './pilotingContext'

/**
 * A crewmate's derived maxima and status, computed one way for every surface
 * (ADR-038 §4).
 *
 * The server serves these to the whole crew (`crew.vitals`, read by the Crew
 * list), and Play's own unit boxes read the same maxima (`unitStats.model.ts`),
 * so the ▲ on the Crew list, a crewmate's row and the player's own box agree.
 *
 * Pure. It reads the abilities, chassis, systems and modules schemas, so they
 * must be loaded first: `preload`, in the browser and in the
 * rooms (`rooms/vitals.ts`).
 */

/**
 * A pilot's max HP and AP. The crawler they crew (`pilot-to-crawler`) sets
 * the Stat Training bonus; with none, the pilot's own `crawlerLevel` does.
 */
export function pilotMaxima(pilot: Pilot, crawler: Pick<Crawler, 'techLevel'> | null) {
  const statInput = { ...pilot, crawlerTechLevel: resolveEffectiveCrawlerLevel(pilot, crawler) }
  const hpParts = pilotMaxHPParts(statInput)
  const apParts = pilotMaxAPParts(statInput)
  return {
    statInput,
    hpParts,
    apParts,
    maxHP: Math.max(0, hpParts.total),
    maxAP: Math.max(0, apParts.total)
  }
}

/**
 * A mech's max SP, EP and Heat, with the parts each ledger lists. Beefcake is
 * a PILOT ability that raises the piloted MECH (ADR-029), so the pilot in it
 * (or assigned to it) and the effects their seat has switched on come in too.
 * `stats` are the chassis's stats where a caller holds them already (a
 * test's narrow chassis); null or omitted reads them from `chassisRef`.
 */
export function mechMaxima(
  mech: Mech,
  pilotAbilities: string[] | undefined,
  switchedOn: readonly string[],
  stats?: Parameters<typeof mechMaxSPParts>[1]
) {
  const chassis = resolveChassisRef(mech.chassisRef)
  const from = stats ?? chassis
  const active = Object.fromEntries(switchedOn.map(ref => [ref, true]))
  const piloting = { ...pilotingContext(mech, pilotAbilities), active }
  const spParts = mechMaxSPParts(mech, from, piloting)
  const epParts = mechMaxEPParts(mech, from, piloting)
  const heatParts = mechMaxHeatParts(mech, from, piloting)
  return {
    chassis,
    active,
    piloting,
    spParts,
    epParts,
    heatParts,
    maxSP: spParts.total,
    maxEP: epParts.total,
    maxHeat: heatParts.total
  }
}

/** Whether the mech's conditions carry a Reactor label (case-insensitive). */
export function mechHasCondition(
  mech: { conditions: readonly string[] },
  label: ReactorCondition
): boolean {
  return hasCondition(mech.conditions, label)
}

export type PilotStatus = {
  /** Derived max HP at or below 0. */
  dead: boolean
  /** Carrying at least one injury. */
  injured: boolean
  /** Ejected from their mech, and not aboard one since (the seat says). */
  ejected: boolean
}

export function pilotStatus(
  pilot: Pilot,
  crawler: Pick<Crawler, 'techLevel'> | null,
  ejected: boolean
): PilotStatus {
  return {
    dead: isPilotDead(pilotMaxima(pilot, crawler).statInput),
    injured: (pilot.injuries ?? []).length > 0,
    ejected
  }
}

export type MechStatus = {
  destroyed: boolean
  shutdown: boolean
  /** Heat at the mech's Heat Capacity: the next point forces a Reactor Overload. */
  overheating: boolean
  /** Destroyed systems and modules, by name. */
  destroyedSystems: string[]
  destroyedModules: string[]
}

/** Each item whose condition is `destroyed`, by its reference name. */
function destroyedItems(
  conditions: Mech['systemConditions'],
  find: (ref: string) => { name: string } | null
): string[] {
  return Object.entries(conditions ?? {})
    .filter(([, condition]) => condition === 'destroyed')
    .map(([key]) => find(slugOfCopy(key))?.name ?? slugOfCopy(key))
}

export function mechStatus(mech: Mech, maxHeat: number): MechStatus {
  return {
    destroyed: mechHasCondition(mech, 'Destroyed'),
    shutdown: mechHasCondition(mech, 'Shutdown'),
    overheating: maxHeat > 0 && resolveGauge(mech.currentHeat) >= maxHeat,
    destroyedSystems: destroyedItems(mech.systemConditions, resolveSystemRef),
    destroyedModules: destroyedItems(mech.moduleConditions, resolveModuleRef)
  }
}

/** Whether the Crew tab flags this pilot: dead, injured or ejected. */
export function pilotNeedsAttention(status: PilotStatus): boolean {
  return status.dead || status.injured || status.ejected
}

/** Whether the Crew tab flags this mech: destroyed, overheating, or an item destroyed. */
export function mechNeedsAttention(status: MechStatus): boolean {
  return (
    status.destroyed ||
    status.overheating ||
    status.destroyedSystems.length > 0 ||
    status.destroyedModules.length > 0
  )
}
