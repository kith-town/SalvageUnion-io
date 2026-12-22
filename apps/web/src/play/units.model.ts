/**
 * The Units column's pure half (play.md §4): which units are live, what the
 * current Downtime step will restore on the mech, the crawler's bay chips,
 * and the mechs left in the hangar. No React and no I/O.
 *
 * A live unit gets − / + on every vital and writes through `entityStore.update`;
 * a reference unit is dashed and read-only. The pilot is always live, the mech
 * only while Boarded, the crawler only in solo Downtime or for the Mediator.
 * "Live" is also "may write now": offline, or for a unit this browser does not
 * hold (a crewmate's mech, a Game crawler only the listing carries), nothing is.
 */

import {
  allDowntimeSteps,
  downtimeGuideSteps,
  downtimeMechPatch,
  mechBayStatus,
  RESTORE_STEP_NAME
} from 'game-domain/rules/downtime'
import type { Crawler } from 'game-domain/schemas/crawler'
import type { Mech } from 'game-domain/schemas/mech'
import type { BoardOption } from './boardMenu.model'
import type { Situation } from './situation.model'
import { bayConditions } from './unitStats.model'

/** Which units take − / + right now. */
export type UnitLiveness = { pilot: boolean; mech: boolean; crawler: boolean }

/**
 * The live rules (play.md §4), each also gated on writes being allowed and
 * on the store holding the unit (a unit the store does not hold has nowhere
 * to write).
 */
export function unitLiveness({
  situation,
  solo,
  mediator,
  canWrite,
  mechHeld,
  crawlerHeld
}: {
  situation: Situation
  /** The pilot plays from the shelf (no Game). */
  solo: boolean
  /** The viewer mediates the pilot's Game. */
  mediator: boolean
  canWrite: boolean
  /** The store holds the mech the column shows. */
  mechHeld: boolean
  /** The store holds the crawler the column shows. */
  crawlerHeld: boolean
}): UnitLiveness {
  return {
    pilot: canWrite,
    mech: canWrite && mechHeld && situation === 'boarded',
    crawler: canWrite && crawlerHeld && ((solo && situation === 'downtime') || mediator)
  }
}

/** What the step will set each mech vital to; a vital the step leaves alone is absent. */
export type MechRestore = { sp?: number; ep?: number; heat?: number }

/**
 * What the current Downtime step will restore on the mech, from the pure
 * patch the Downtime step box applies (`downtimeMechPatch`): nothing unless
 * the step is "Restore your Mech & Pilot". A damaged or missing Mech Bay
 * restores nothing (p.221); with no crawler at all, the bay is assumed whole
 * and the crawler Tech 1, as the patch itself assumes.
 */
export function mechRestorePreview(
  mech: Mech,
  pilotAbilities: string[] | undefined,
  crawler: Pick<Crawler, 'crawlerBays' | 'techLevel'> | null,
  stepIndex: number | null,
  /** The Tech Level the Pilot names where no crawler is linked. */
  pilotTl = 1
): MechRestore {
  if (stepIndex === null) return {}
  if (downtimeGuideSteps()[stepIndex]?.name !== RESTORE_STEP_NAME) return {}
  const crawlerTl = crawler?.techLevel ?? pilotTl
  const patch = downtimeMechPatch(
    mech,
    pilotAbilities,
    crawlerTl,
    // A Chassis repair still to be paid for starts unticked in the step box, so it is not promised.
    { ...allDowntimeSteps(), repairChassis: false },
    crawler === null ? undefined : mechBayStatus(crawler)
  )
  return {
    ...(patch.currentSP === undefined ? {} : { sp: patch.currentSP }),
    ...(patch.currentEP === undefined ? {} : { ep: patch.currentEP }),
    ...(patch.currentHeat === undefined ? {} : { heat: patch.currentHeat })
  }
}

/** One bay chip: its name, and whether it is damaged. */
export type BayChip = { name: string; damaged: boolean }

/**
 * The crawler's bays as its box shows them: every one (a chip is never
 * dropped for room, C3), damaged ones first, then the rest in the crawler's
 * order.
 */
export function bayChips(crawler: Crawler): BayChip[] {
  const bays = bayConditions(crawler).map(({ name, damaged }) => ({ name, damaged }))
  return [...bays.filter(b => b.damaged), ...bays.filter(b => !b.damaged)]
}

/**
 * The pilot's other mechs, as the hangar lists them: those Board offers that
 * are the pilot's own (in a Game, a crewmate's mech or an unassigned spare is
 * the Board menu's, not this hangar's; so is a mech another of your pilots is
 * assigned), less the one the column already shows.
 */
export function hangarMechs(options: readonly BoardOption[], shownId: string | null) {
  return options.filter(
    option =>
      option.mechId !== shownId &&
      option.flownByOther !== true &&
      (option.state === 'yours' || option.state === 'destroyed')
  )
}

/**
 * Solo, where a Downtime line that needs a Union Crawler sends the player to
 * make one: the pilot carried, so the crawler takes them and their mech as
 * crew, and finishing comes back to this Downtime (`?back=play`, r5 A13).
 */
export function makeCrawlerHref(pilotId: string | null): string {
  if (pilotId === null) return '/crawlers/new'
  return `/crawlers/new?pilot=${encodeURIComponent(pilotId)}&back=play`
}
