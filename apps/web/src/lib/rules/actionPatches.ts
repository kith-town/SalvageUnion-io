/**
 * actionPatches — the thin, PURE driver over the rules engine that the
 * sheets share. Nothing here touches React or the store: every function takes the
 * live numbers (+ an injectable `Roll`) and returns the `Partial<Mech>` /
 * `Partial<Pilot>` write-through patch the caller
 * hands to `storeState.update(...)`. This keeps the button/action handlers trivially testable
 * (assert the patch) and keeps the ADR-006 pure-math boundary intact — the math
 * lives in `lib/rules/*`, this only assembles patches and readouts.
 *
 * ADR-007 boundary: non-destructive bookkeeping (Heat/EP/uses/SP deltas,
 * Vent, Shutdown toggle) is assembled into an auto-apply patch; a destructive
 * consequence (a Meltdown's mech Destroyed) is NEVER folded into the returned
 * patch — it stays an explicit player call at the UI layer.
 */

import { withCondition } from 'game-domain/mechConditions'
import { mechMaxima, pilotMaxima } from 'game-domain/rules/crewStatus'
import type { Crawler } from 'game-domain/schemas/crawler'
import type { Mech } from 'game-domain/schemas/mech'
import type { Pilot } from 'game-domain/schemas/pilot'
import type { RefMetaAction } from 'salvageunion-reference'
import { resultForTable, SalvageUnionReference } from 'salvageunion-reference'
import type {
  CoreRollBand,
  HeatCheckEffect,
  OverloadTable,
  Roll
} from 'salvageunion-reference/rules'
import {
  canActivateAction,
  canPush,
  clampHeat,
  describePushOutcome,
  overloadTableName,
  overloadTableOf,
  performPush,
  resolveGauge,
  resolvePoolStart
} from 'salvageunion-reference/rules'
import type { PlayActionCurrency } from './actionList'
import type { MechItemEconomy } from './mechItems'

// ---------------------------------------------------------------------------
// Reactor — Push / Heat Check / Vent / Shutdown (play.md §8)
// ---------------------------------------------------------------------------

/**
 * A resolved Heat Check as the mech patch Play writes. Heat and the Shutdown band (shutdown, Vulnerable, SP) auto-apply; a Meltdown's
 * destruction is a player-confirmed step (ADR-007, like Critical Damage), so
 * it only raises `meltdown` for the caller to offer the confirm.
 */
function reactorPatch(
  effect: HeatCheckEffect,
  currentHeat: number,
  conditions: readonly string[]
): { patch: Partial<Mech>; meltdown: boolean } {
  const patch: Partial<Mech> = { currentHeat }
  if (effect.shutdown) {
    patch.conditions = withCondition(
      withCondition(conditions, 'Shutdown', true),
      'Vulnerable',
      true
    )
    patch.currentSP = effect.nextSP
  }
  return { patch, meltdown: effect.destroyed }
}

/**
 * Push: +2 Heat then an immediate Heat Check (`reactorPatch`): a Meltdown is
 * held back (`meltdown: true`) for the caller's player-confirm (ADR-007).
 * Destroyed System/Module bands are likewise left for the player to mark.
 */
export function pushPatch(args: {
  heat: number
  heatCap: number
  currentSP: number
  /** The mech's conditions now: an overheat adds Shutdown and Vulnerable to them. */
  conditions: readonly string[]
  roll: Roll
  table?: OverloadTable
}): {
  patch: Partial<Mech>
  effect: HeatCheckEffect
  nextHeat: number
  meltdown: boolean
} {
  const { nextHeat, effect } = performPush(args)
  const { patch, meltdown } = reactorPatch(effect, nextHeat, args.conditions)
  return { patch, effect, nextHeat, meltdown }
}

/**
 * A Push on `mech` as it stands (the caller reads it fresh from the store): the
 * patch, what it came to and whether it melted down, or null where +2 Heat
 * would pass the Heat Cap (Core Book p.234). The pilot's
 * abilities raise the maxima the mech starts from (Beefcake, `mechMaxima`).
 */
export function mechPush(
  mech: Mech,
  pilotAbilities: string[] | undefined,
  roll: Roll
): {
  patch: Partial<Mech>
  text: string
  meltdown: boolean
  /** The overload die, where the Heat Check overloaded. */
  overloadRoll?: number
  /** What the overload does to the Pilot (a Bio-Chassis's), for `pilotOverloadPatch`. */
  effect: HeatCheckEffect
} | null {
  const { chassis, maxSP, maxHeat: heatCap } = mechMaxima(mech, pilotAbilities, [])
  const heat = resolveGauge(mech.currentHeat, heatCap)
  if (!canPush(heat, heatCap)) return null
  const table = overloadTableOf(chassis)
  const { patch, effect, nextHeat, meltdown } = pushPatch({
    heat,
    heatCap,
    // Unrecorded SP means undamaged. At 0 an Overheat wrote the mech straight
    // to SP 0 — one hit from destroyed — without it ever having taken damage.
    currentSP: resolvePoolStart(mech.currentSP, maxSP),
    conditions: mech.conditions,
    roll,
    table
  })
  const { overloadRoll } = effect.result
  return {
    patch,
    text: describePushOutcome(nextHeat, effect, table),
    meltdown,
    effect,
    ...(overloadRoll === undefined ? {} : { overloadRoll })
  }
}

/**
 * What a Bio-Chassis overload does to its Pilot (We Were Here First p.79): a
 * Bio-Overload's HP damage equal to the Heat, or a Pilot Overload's Minor or
 * Major Injury. Null when the overload leaves the Pilot alone, as every
 * Reactor Overload row does. The crawler the pilot crews sets their max HP
 * (Stat Training, `pilotMaxima`).
 */
export function pilotOverloadPatch(
  pilot: Pilot,
  crawler: Pick<Crawler, 'techLevel'> | null,
  effect: HeatCheckEffect
): Partial<Pilot> | null {
  const patch: Partial<Pilot> = {}
  if (effect.pilotDamage !== undefined) {
    const hp = resolvePoolStart(pilot.currentHP, pilotMaxima(pilot, crawler).maxHP)
    patch.currentHP = Math.max(0, hp - effect.pilotDamage)
  }
  if (effect.pilotInjury !== undefined) {
    patch.injuries = [
      ...(pilot.injuries ?? []),
      { severity: effect.pilotInjury, note: overloadTableName('bio') }
    ]
  }
  return Object.keys(patch).length === 0 ? null : patch
}

// ---------------------------------------------------------------------------
// Resolve flow — cost choice, variable Hot, Apply outcome (play.md §8)
// ---------------------------------------------------------------------------

/**
 * Whether the action's Hot cost is variable — a trait `{type:'Hot', amount:'X'}`.
 * These need a player-picked amount (a `− X +` stepper); the stored data only
 * marks heat as variable, never a value/range.
 */
export function hasVariableHot(action: RefMetaAction): boolean {
  return (action.traits ?? []).some(t => t.type === 'Hot' && t.amount === 'X')
}

/** Whether one activation's Hot Heat applies, and whether it fits under the Heat Cap. */
export type ActivationHeatGate = { applies: boolean; ok: boolean }

/**
 * The Heat gate on one activation. Only an EP activation made from the cockpit
 * makes Heat (a pilot on foot carries none), so only that one `applies`; it is
 * `ok` when it adds no Heat or its Heat would not take the Mech past its Heat
 * Cap (`canActivateAction`).
 */
export function activationHeatGate(args: {
  currency: PlayActionCurrency
  onFoot: boolean
  heat: number
  currentHeat: number
  heatCap: number
}): ActivationHeatGate {
  const applies = args.currency === 'EP' && !args.onFoot
  const ok =
    !applies || args.heat <= 0 || canActivateAction(args.currentHeat, args.heat, args.heatCap)
  return { applies, ok }
}

/**
 * Classify a rolled outcome for the Apply step (ADR-007). A Cascade Failure is
 * the destructive band — its severe consequence must NEVER be auto-written; the
 * resolve hands it to the player in a Callout, who
 * takes the damage on the unit's gauge. Every other band is non-destructive and
 * auto-commits.
 */
export function isDestructiveOutcome(band: CoreRollBand): boolean {
  return band === 'cascade'
}

/**
 * The rolled row's text, verbatim from the Core Mechanic roll table (ruleset
 * §3.6: copy is 1:1 with the SRD). The resolve readout prints this under the
 * band, never the rules module's condensed summary.
 */
export function coreMechanicRowText(roll: number): string {
  return tableRow('Core Mechanic', roll).value
}

/** The row a die lands on, on the table named: its label where it prints one, and its text. */
export function tableRow(name: string, roll: number): { label?: string; value: string } {
  const row = resultForTable(SalvageUnionReference.RollTables.getByName(name)?.table, roll)
  return row.success ? row.result : { value: '' }
}

/** The write-through patch for one on-foot (AP) activation. */
export function pilotActivationPatch(args: { apCost: number; currentAP: number }): Partial<Pilot> {
  if (args.apCost <= 0) return {}
  return { currentAP: Math.max(0, args.currentAP - args.apCost) }
}

/**
 * The write-through patch for one activation — spend EP, add Hot Heat (clamped
 * to cap), tick the Uses counter down. The Uses
 * map is the `itemUses` shape the sheet's hand edit (`setItemUses` in
 * `mechSheetActions.model.ts`) writes, so the two can't drift.
 */
export function activationPatch(args: {
  /** The item's key in the Uses map (`copyKeys`). */
  itemKey: string
  economy: MechItemEconomy
  currentEP: number
  currentHeat: number
  heatCap: number
  prevUses: Record<string, number> | undefined
}): Partial<Mech> {
  const { itemKey, economy, currentEP, currentHeat, heatCap, prevUses } = args
  const patch: Partial<Mech> = {}
  if (economy.epCost > 0) {
    patch.currentEP = Math.max(0, currentEP - economy.epCost)
  }
  if (economy.heat > 0) {
    patch.currentHeat = clampHeat(currentHeat + economy.heat, heatCap)
  }
  if (economy.maxUses > 0) {
    const prev = prevUses ?? {}
    const remaining = Math.min(prev[itemKey] ?? economy.maxUses, economy.maxUses)
    patch.itemUses = { ...prev, [itemKey]: Math.max(0, remaining - 1) }
  }
  return patch
}
