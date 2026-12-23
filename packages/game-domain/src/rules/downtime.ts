import { crawlerTechLevelOf } from '../crawlerLevel'
import { slugOfCopy } from '../itemCopies'
import { hasCondition, withCondition } from '../mechConditions'
/**
 * Union Crawler Downtime Procedure.
 *
 * Salvage Union Core Book p.227-228 — the per-session bookkeeping loop that
 * today costs ~8 manual edits across three sheets. Rules summary:
 *
 * - "Restore your Mech & Pilot" (p.228): a mech's SP and Energy fully restore
 *   and its Heat drops to 0. Damaged Mech Chassis, Systems and Modules are
 *   repaired to Intact as long as their Tech Level is ≤ the Crawler's
 *   (Destroyed items are never repaired — they are salvage).
 * - Mech Bay (p.221): restore and repair happen IN the Mech Bay. "If the
 *   Mech Bay becomes damaged, your Mechs can no longer restore SP and EP
 *   during Downtime. Their Chassis as well as any Systems or Modules will
 *   not be repaired if they are damaged." Mirrors the Med Bay gate below.
 * - Med Bay (p.223): Tech 1-2 heals a pilot to full HP; Tech 3-4 also heals
 *   Minor Injuries; Tech 5-6 also heals Major Injuries. "If the Med Bay is
 *   damaged, you cannot heal any of your Pilot's Hit Points or injuries."
 *   AP restores through Downtime rest regardless (the damage clause blocks
 *   only HP + injuries).
 * - "Train your Pilot" (p.228): +1 Training Point per pilot per Downtime.
 * - Uses (X) counters recharge after Downtime. The Orbital
 *   Lance Controller explicitly never regains uses — it stays hand-managed.
 * - Once-per-Downtime bookkeeping resets: used pilot abilities and the
 *   Background/Keepsake/Motto 'Used' toggles.
 * - Upkeep (p.227): 5 Scrap of the crawler's Tech Level per
 *   Downtime. Paying it is a separate economy action (a later package) —
 *   this module only names the cost for the prompt.
 *
 * This module is PURE (no React, no store, no randomness): it computes
 * per-entity patches the caller applies through the entity store. Per ADR-007 every step is
 * individually skippable — the runner dialog shows what will be applied and
 * the player deselects anything the table rules differently.
 */

import { SalvageUnionReference } from 'salvageunion-reference'
import {
  halfSalvageValue,
  pilotMaxAP,
  pilotMaxHP,
  resolveChassisRef,
  resolveGauge,
  resolveInstalledRef
} from 'salvageunion-reference/rules'
import type { Crawler } from '../schemas/crawler'
import type { ItemConditionMap } from '../schemas/itemCondition'
import type { Mech } from '../schemas/mech'
import type { Pilot } from '../schemas/pilot'
import { mechHasCondition, mechMaxima } from './crewStatus'

// ---------------------------------------------------------------------------
// Steps
// ---------------------------------------------------------------------------

/** The skippable Downtime steps, in rules order (p.227-228). */
const DOWNTIME_STEP_KEYS = [
  'restoreMechs',
  'repairItems',
  'repairChassis',
  'healPilots',
  'healInjuries',
  'trainPilots',
  'rechargeUses',
  'clearUsed'
] as const

export type DowntimeStepKey = (typeof DOWNTIME_STEP_KEYS)[number]

/** Which steps the player left enabled (ADR-007: every step skippable). */
export type DowntimeSteps = Record<DowntimeStepKey, boolean>

/** All steps enabled — the dialog's starting state. */
export function allDowntimeSteps(): DowntimeSteps {
  return {
    restoreMechs: true,
    repairItems: true,
    repairChassis: true,
    healPilots: true,
    healInjuries: true,
    trainPilots: true,
    rechargeUses: true,
    clearUsed: true
  }
}

/**
 * The Crawler Downtime step Upkeep belongs to (p.227). Inside a Game's
 * Downtime, Upkeep is paid in this step and no other; the crawler sheet stays
 * editable at any time.
 */
export const UPKEEP_STEP_NAME = 'Upkeep & Upgrade'

/** The Crawler Downtime step whose patches restore a mech and heal a pilot (p.228). */
export const RESTORE_STEP_NAME = 'Restore your Mech & Pilot'

/** The Crawler Downtime step a pilot trains in (p.228). */
export const TRAIN_STEP_NAME = 'Train your Pilot'

/**
 * The Crawler Downtime step crafting belongs to (p.228), where a Nanite
 * Processing Bay processes Inert Meld Nanites (False Flag p.66): after Trade,
 * so what the table means to sell is sold first.
 */
export const CRAFT_STEP_NAME = 'Craft Mech Chassis, Systems, and Modules'

/** The Crawler Downtime step a pilot takes equipment from the Armoury in (p.228). */
export const EQUIPMENT_STEP_NAME = 'Obtain Pilot Equipment'

/** The Crawler Downtime guide's steps, in order; empty when the guide is missing. */
export function downtimeGuideSteps() {
  return SalvageUnionReference.Guides.find(g => g.guideType === 'downtime')?.steps ?? []
}

/** How many steps the Downtime procedure has (the reference guide's). */
export function downtimeStepCount(): number {
  return downtimeGuideSteps().length
}

/**
 * The Downtime steps' names, in order (Workshop Manual p.227–228): "Tally
 * Salvage" … "Prepare for the next Salvage Run". The Mediator's step track
 * draws these, so it shows the guide's ten rather than a board's five.
 */
export function downtimeStepNames(): string[] {
  return downtimeGuideSteps().map(step => step.name)
}

/**
 * Where the table is in the Downtime guide: `stepIndex` clamped to its steps
 * (the first when unset), the step itself, how many there are, and whether it
 * is the last.
 */
export function currentDowntimeStep(stepIndex: number | null | undefined) {
  const steps = downtimeGuideSteps()
  const count = steps.length
  const index = Math.min(Math.max(stepIndex ?? 0, 0), Math.max(count - 1, 0))
  return { steps, index, step: steps[index], count, last: index >= count - 1 }
}

/**
 * Whether the Downtime step at `stepIndex` is the Upkeep step, read from the
 * Crawler Downtime guide (the steps Play's Downtime renders). False when
 * Downtime is not running.
 */
export function isUpkeepStep(stepIndex: number | null): boolean {
  if (stepIndex === null) return false
  return downtimeGuideSteps()[stepIndex]?.name === UPKEEP_STEP_NAME
}

/** The first Crawler Downtime step, where the haul is tallied and its Scrap moved (p.227). */
export const TALLY_STEP_NAME = 'Tally Salvage'

/** Whether the step at `stepIndex` is Tally Salvage. */
export function isTallyStep(stepIndex: number | null): boolean {
  if (stepIndex === null) return false
  return downtimeGuideSteps()[stepIndex]?.name === TALLY_STEP_NAME
}

/**
 * Whether a Game's step has nothing for a player's seat (r6 D2): Upkeep, which
 * the Mediator pays. Such a step counts as done for every seat, so nobody
 * presses Mark done on it.
 */
export function isSeatFreeStep(stepIndex: number | null): boolean {
  return isUpkeepStep(stepIndex)
}

// ---------------------------------------------------------------------------
// Med Bay gate (p.223)
// ---------------------------------------------------------------------------

export type MedBayStatus = {
  /** A Med Bay is installed on the crawler. */
  present: boolean
  /** The installed Med Bay is currently Damaged. */
  damaged: boolean
  /** present && !damaged — HP and injuries can heal at all. */
  operational: boolean
  /** operational && crawler Tech 3+ — Minor Injuries heal. */
  healsMinor: boolean
  /** operational && crawler Tech 5+ — Major Injuries heal. */
  healsMajor: boolean
}

const MED_BAY = 'med-bay'

/**
 * The crawler's Med Bay capability this Downtime: presence + Damaged state of
 * the installed bay, banded by the crawler's Tech Level (Tech 1-2 HP only,
 * Tech 3-4 + Minor, Tech 5-6 + Major — p.223). No Med Bay, or a Damaged one,
 * blocks HP and injury healing entirely.
 */
export function medBayStatus(crawler: Pick<Crawler, 'crawlerBays' | 'techLevel'>): MedBayStatus {
  const entry = (crawler.crawlerBays ?? []).find(bay => bay.bayRef === MED_BAY)
  const present = entry !== undefined
  const damaged = present && (entry.condition ?? 'intact') === 'damaged'
  const operational = present && !damaged
  const tl = crawlerTechLevelOf(crawler)
  return {
    present,
    damaged,
    operational,
    healsMinor: operational && tl >= 3,
    healsMajor: operational && tl >= 5
  }
}

// ---------------------------------------------------------------------------
// Mech Bay gate (p.221)
// ---------------------------------------------------------------------------

export type MechBayStatus = {
  /** A Mech Bay is installed on the crawler. */
  present: boolean
  /** The installed Mech Bay is currently Damaged. */
  damaged: boolean
  /** present && !damaged — SP/EP/Heat restore and Downtime repairs can run. */
  operational: boolean
}

const MECH_BAY = 'mech-bay'

/**
 * The crawler's Mech Bay capability this Downtime. Every Union Crawler has a
 * Mech Bay at the crawler's own Tech Level (p.240), but a Damaged one blocks
 * SP/EP restoration and all Downtime repairs (p.221) — and a missing entry
 * (data drift) is reported so the runner can surface it instead of silently
 * restoring anyway.
 */
export function mechBayStatus(crawler: Pick<Crawler, 'crawlerBays'>): MechBayStatus {
  const entry = (crawler.crawlerBays ?? []).find(bay => bay.bayRef === MECH_BAY)
  const present = entry !== undefined
  const damaged = present && (entry.condition ?? 'intact') === 'damaged'
  return { present, damaged, operational: present && !damaged }
}

// ---------------------------------------------------------------------------
// Mech patch (restore + repair + recharge)
// ---------------------------------------------------------------------------

/** The 'Chassis Damaged' condition, as a player writes it: nothing in the app does, and a Mech at 0 SP reads the same. */
export const CHASSIS_DAMAGED_CONDITION = 'Chassis Damaged'

/** Conditions without 'Chassis Damaged', however it was written. */
const chassisMended = (conditions: readonly string[]): string[] =>
  conditions.filter(c => c.trim().toLowerCase() !== CHASSIS_DAMAGED_CONDITION.toLowerCase())

/** Resolve an installed system/module's key (`copyKeys`) to its Tech Level. */
function installedItemTechLevel(ref: string): number | undefined {
  const item = resolveInstalledRef(slugOfCopy(ref))
  return typeof item?.techLevel === 'number' ? item.techLevel : undefined
}

/** Resolve the mech's chassis Tech Level from its `chassisRef` slug. */
function chassisTechLevel(chassisRef: string): number | undefined {
  const chassis = resolveChassisRef(chassisRef)
  return typeof chassis?.techLevel === 'number' ? chassis.techLevel : undefined
}

/**
 * What a downed Mech's Chassis costs to repair where the crawler cannot do it
 * for free (Core Book p.221): half its Salvage Value in Scrap of its Tech
 * Level or higher. Null at any other time: SP left, a Chassis of the crawler's
 * Tech Level or lower, or one with no numeric Tech Level.
 */
export function chassisRepairDue(
  mech: Pick<Mech, 'currentSP' | 'conditions' | 'chassisRef'>,
  crawlerTl: number
): { cost: number; tl: number } | null {
  if (mech.currentSP !== 0 && !hasCondition(mech.conditions, CHASSIS_DAMAGED_CONDITION)) return null
  const chassis = resolveChassisRef(mech.chassisRef)
  const tl = chassis?.techLevel
  if (typeof tl !== 'number' || tl <= crawlerTl) return null
  return { cost: halfSalvageValue(chassis?.salvageValue ?? 0), tl }
}

export type RepairableItems = {
  /** Damaged system/module refs the Downtime repair flips to Intact. */
  repairable: string[]
  /** Damaged refs that stay Damaged: Tech Level above the crawler's, or unresolvable. */
  blocked: string[]
  /** The 'Chassis Damaged' condition clears (chassis TL ≤ crawler TL). */
  chassisRepairable: boolean
}

/**
 * Which of the mech's Damaged items this Downtime repairs: systems/modules
 * (and the chassis' 'Chassis Damaged' condition) with a Tech Level ≤ the
 * crawler's flip to Intact (p.228). Destroyed items are never repaired;
 * unresolvable refs (custom items) are left alone and reported as blocked.
 */
export function repairableItems(
  mech: Pick<Mech, 'systemConditions' | 'moduleConditions' | 'conditions' | 'chassisRef'>,
  crawlerTl: number
): RepairableItems {
  const repairable: string[] = []
  const blocked: string[] = []
  const damagedRefs = [
    ...Object.entries(mech.systemConditions ?? {}),
    ...Object.entries(mech.moduleConditions ?? {})
  ]
    .filter(([, condition]) => condition === 'damaged')
    .map(([ref]) => ref)
  for (const ref of damagedRefs) {
    const tl = installedItemTechLevel(ref)
    if (tl !== undefined && tl <= crawlerTl) {
      repairable.push(ref)
    } else {
      blocked.push(ref)
    }
  }

  const chassisDamaged = mech.conditions.some(
    c => c.trim().toLowerCase() === CHASSIS_DAMAGED_CONDITION.toLowerCase()
  )
  const chassisTl = chassisTechLevel(mech.chassisRef)
  const chassisRepairable = chassisDamaged && chassisTl !== undefined && chassisTl <= crawlerTl

  return { repairable, blocked, chassisRepairable }
}

/** Flip every repairable ref in a condition map to 'intact' (others untouched). */
function repairConditionMap(
  map: ItemConditionMap | undefined,
  repairable: ReadonlySet<string>
): ItemConditionMap | undefined {
  if (!map) return undefined
  let changed = false
  const next: ItemConditionMap = {}
  for (const [ref, condition] of Object.entries(map)) {
    if (condition === 'damaged' && repairable.has(ref)) {
      next[ref] = 'intact'
      changed = true
    } else {
      next[ref] = condition
    }
  }
  return changed ? next : undefined
}

/**
 * The Downtime patch for one mech. Only fields that actually change are
 * included — an empty patch means "skip the write". A Destroyed mech is
 * skipped entirely: Downtime repairs Damaged, never resurrects Destroyed
 * (build a new mech in the Crafting Bay instead).
 *
 * `mechBay` gates restore + repair (p.221: a Damaged — or missing — Mech Bay
 * blocks both; Uses still recharge, that is Downtime rest, not the bay).
 * Omitted = assume operational, for callers outside the crawler context.
 *
 * `pilotAbilities` are the abilities of the pilot assigned to the mech: Beefcake
 * raises the piloted mech's Max SP, so restore reaches the max the sheet shows.
 * Switched-on effects are scene-long and never count at Downtime.
 */
export function downtimeMechPatch(
  mech: Mech,
  pilotAbilities: string[] | undefined,
  crawlerTl: number,
  steps: DowntimeSteps,
  mechBay?: Pick<MechBayStatus, 'operational'>
): Partial<Mech> {
  if (mechHasCondition(mech, 'Destroyed')) return {}
  const patch: Partial<Mech> = {}
  const bayOperational = mechBay?.operational ?? true
  const { maxSP, maxEP } = mechMaxima(mech, pilotAbilities, [])
  // A Chassis the crawler cannot repair for free keeps its SP until it is paid for.
  const chassisDue = chassisRepairDue(mech, crawlerTl) !== null

  if (bayOperational && (chassisDue ? steps.repairChassis : steps.restoreMechs)) {
    if (mech.currentSP !== undefined && mech.currentSP !== maxSP) patch.currentSP = maxSP
  }

  if (steps.restoreMechs && bayOperational) {
    if (mech.currentEP !== undefined && mech.currentEP !== maxEP) patch.currentEP = maxEP
    if (resolveGauge(mech.currentHeat) !== 0) patch.currentHeat = 0
    // The Reactor's Shutdown and Vulnerable are a fight's, never next week's
    // (Core Book p.202, r7 D2): rest clears them as it cools the Heat.
    const rested = withCondition(
      withCondition(mech.conditions, 'Shutdown', false),
      'Vulnerable',
      false
    )
    if (rested.length !== mech.conditions.length) patch.conditions = rested
  }

  if (steps.repairItems && bayOperational) {
    const { repairable, chassisRepairable } = repairableItems(mech, crawlerTl)
    const repairSet = new Set(repairable)
    const nextSystems = repairConditionMap(mech.systemConditions, repairSet)
    if (nextSystems) patch.systemConditions = nextSystems
    const nextModules = repairConditionMap(mech.moduleConditions, repairSet)
    if (nextModules) patch.moduleConditions = nextModules
    if (chassisRepairable) patch.conditions = chassisMended(patch.conditions ?? mech.conditions)
  }

  if (steps.repairChassis && bayOperational && chassisDue) {
    const conditions = patch.conditions ?? mech.conditions
    if (hasCondition(conditions, CHASSIS_DAMAGED_CONDITION))
      patch.conditions = chassisMended(conditions)
  }

  if (steps.rechargeUses && Object.keys(mech.itemUses ?? {}).length > 0) {
    // Absent key = full uses — clearing the map recharges everything.
    patch.itemUses = {}
  }

  return patch
}

// ---------------------------------------------------------------------------
// Pilot patch (heal + train + recharge + once-per-Downtime resets)
// ---------------------------------------------------------------------------

/**
 * Equipment that never regains Uses at Downtime (hand-managed): the Orbital
 * Lance Controller's satellite only ever holds three strikes.
 */
const NEVER_RECHARGE_EQUIPMENT = ['orbital-lance-controller'] as const

/** True when an equipmentUses key (an equipment slug) is a never-recharge item. */
function isNeverRecharge(ref: string): boolean {
  return NEVER_RECHARGE_EQUIPMENT.some(slug => slug === ref)
}

/**
 * The Downtime patch for one pilot. Only fields that actually change are
 * included — an empty patch means "skip the write".
 *
 * Ordering matters: injuries heal FIRST, then HP restores to the max derived
 * from the injuries that remain — healing a Minor Injury at a Tech 3 Med Bay
 * restores the pilot to the recovered maximum in one pass.
 *
 * `crawlerTechLevel` is the pilot's effective crawler tier
 * (`resolveEffectiveCrawlerLevel`) — it raises max HP/AP via Stat Training, so
 * rest restores to the same maximum the sheet shows. Absent = Tech 1.
 */
export function downtimePilotPatch(
  pilot: Pilot,
  medBay: MedBayStatus,
  steps: DowntimeSteps,
  crawlerTechLevel?: number
): Partial<Pilot> {
  const patch: Partial<Pilot> = {}

  // Heal injuries per the Med Bay bands (p.223).
  let remainingInjuries = pilot.injuries ?? []
  if (steps.healInjuries && (medBay.healsMinor || medBay.healsMajor)) {
    const next = remainingInjuries.filter(
      i =>
        (i.severity === 'minor' && !medBay.healsMinor) ||
        (i.severity === 'major' && !medBay.healsMajor)
    )
    if (next.length !== remainingInjuries.length) {
      patch.injuries = next
      remainingInjuries = next
    }
  }

  if (steps.healPilots) {
    // AP restores through Downtime rest regardless of the Med Bay (p.228);
    // HP healing requires an operational Med Bay (p.223).
    const maxAP = Math.max(0, pilotMaxAP({ ...pilot, crawlerTechLevel }))
    if (pilot.currentAP !== undefined && pilot.currentAP !== maxAP) patch.currentAP = maxAP
    if (medBay.operational) {
      const maxHP = Math.max(
        0,
        pilotMaxHP({ ...pilot, injuries: remainingInjuries, crawlerTechLevel })
      )
      if (pilot.currentHP !== undefined && pilot.currentHP !== maxHP) patch.currentHP = maxHP
    }
  }

  if (steps.trainPilots) {
    patch.trainingPoints = (pilot.trainingPoints ?? 0) + 1
  }

  if (steps.rechargeUses) {
    const uses = pilot.equipmentUses ?? {}
    const kept = Object.fromEntries(Object.entries(uses).filter(([ref]) => isNeverRecharge(ref)))
    if (Object.keys(kept).length !== Object.keys(uses).length) {
      // Absent key = full uses; never-recharge items keep their count.
      patch.equipmentUses = kept
    }
  }

  if (steps.clearUsed) {
    if ((pilot.usedAbilities ?? []).length > 0) patch.usedAbilities = []
    if (Object.values(pilot.usedToggles ?? {}).some(used => used === true)) {
      patch.usedToggles = {}
    }
  }

  return patch
}
