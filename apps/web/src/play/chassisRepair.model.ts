/**
 * What Restore owes a Chassis above the crawler's Tech Level (Workshop Manual
 * p.221), read by the step's plan and by the repair left for later
 * (`PlayChassisRepair`), and the step switches both are built from.
 */

import type { DowntimeStepKey, DowntimeSteps } from 'game-domain/rules/downtime'
import { chassisRepairDue, downtimeMechPatch, mechBayStatus } from 'game-domain/rules/downtime'
import type { Crawler } from 'game-domain/schemas/crawler'
import type { Mech } from 'game-domain/schemas/mech'
import type { Pilot } from 'game-domain/schemas/pilot'

/** Every step off: a line switches its own on. */
function noDowntimeSteps(): DowntimeSteps {
  return {
    restoreMechs: false,
    repairItems: false,
    repairChassis: false,
    healPilots: false,
    healInjuries: false,
    trainPilots: false,
    rechargeUses: false,
    clearUsed: false
  }
}

/** Only these steps on. */
export function onlySteps(keys: readonly DowntimeStepKey[]): DowntimeSteps {
  const steps = noDowntimeSteps()
  for (const key of keys) steps[key] = true
  return steps
}

/** The Tech Level Restore works at: the crawler's, or with none the one the Pilot names. */
export const restoreTechLevel = (crawler: Crawler | null, pilotTl: number): number =>
  crawler?.techLevel ?? pilotTl

/**
 * What a Chassis above the crawler's Tech Level is owed (p.221): the Scrap its
 * repair costs, and the patch once that is paid. Null with none to repair.
 */
export function chassisRepair(
  mech: Mech,
  pilot: Pilot | null,
  crawler: Crawler | null,
  tl: number
) {
  const due = chassisRepairDue(mech, tl)
  if (due === null) return null
  const patch = downtimeMechPatch(
    mech,
    pilot?.abilities,
    tl,
    onlySteps(['repairChassis']),
    crawler ? mechBayStatus(crawler) : undefined
  )
  return Object.keys(patch).length === 0 ? null : { due, patch }
}
