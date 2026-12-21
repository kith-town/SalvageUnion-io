/**
 * Soft-warning rule evaluation.
 *
 * Soft warnings are non-blocking rule violations surfaced at save time. The
 * user sees them in a confirm-and-proceed dialog and may dismiss them. They do
 * not prevent saving — they inform and protect against common mistakes.
 *
 * This module is intentionally kept to documented cases only.
 *
 * All functions are pure — no side effects, no async, no React.
 */

import type {
  AbilityInput,
  AbilityTier,
  EditSnapshot,
  MechSnapshot,
  PilotSnapshot,
  SoftWarning,
  SoftWarningContext
} from './types'

// ---------------------------------------------------------------------------
// Internal helpers
// ---------------------------------------------------------------------------

function warn(code: string, message: string): SoftWarning {
  return { code, message, severity: 'warn' }
}

// ---------------------------------------------------------------------------
// Pilot warning checks (advancement prerequisites)
//
// All checks are tier/tree-driven and evaluate the AFTER state — they need an
// enriched snapshot (enrichPilotSnapshot resolves tree/level/tier from
// salvageunion-reference). Un-enriched abilities (no tree/tier) are skipped,
// so raw string[]-shaped callers degrade to "no warnings", never to noise.
// ---------------------------------------------------------------------------

function abilityLabel(a: AbilityInput): string {
  return a.name ?? a.ref
}

/** Count of abilities in the given tier. */
function tierCount(abilities: AbilityInput[], tier: AbilityTier): number {
  return abilities.filter(a => a.tier === tier).length
}

/** True when at least one core tree has 3+ selected abilities (a complete tree). */
function hasCompleteCoreTree(abilities: AbilityInput[]): boolean {
  const perTree = new Map<string, number>()
  for (const a of abilities) {
    if (a.tier !== 'core' || a.tree === undefined) continue
    perTree.set(a.tree, (perTree.get(a.tree) ?? 0) + 1)
  }
  return [...perTree.values()].some(n => n >= 3)
}

/**
 * Core trees are taken in order: an ability at numeric level n requires every
 * lower level of the same tree. Applies to any tree with numeric levels
 * (core AND advanced trees both run 1→3).
 */
function checkTreeOrder(after: PilotSnapshot): SoftWarning[] {
  const warnings: SoftWarning[] = []
  const levelsByTree = new Map<string, Set<number>>()
  for (const a of after.abilities) {
    if (a.tree === undefined || typeof a.level !== 'number') continue
    const set = levelsByTree.get(a.tree) ?? new Set<number>()
    set.add(a.level)
    levelsByTree.set(a.tree, set)
  }
  for (const a of after.abilities) {
    if (a.tree === undefined || typeof a.level !== 'number' || a.level <= 1) continue
    const taken = levelsByTree.get(a.tree)
    const missing: number[] = []
    for (let lvl = 1; lvl < a.level; lvl++) {
      if (!taken?.has(lvl)) missing.push(lvl)
    }
    if (missing.length > 0) {
      warnings.push(
        warn(
          'ABILITY_TREE_ORDER',
          `"${abilityLabel(a)}" is level ${a.level} in the ${a.tree} tree, but level ` +
            `${missing.join(' and ')} of that tree ${missing.length === 1 ? "hasn't" : "haven't"} ` +
            `been taken — trees are taken in order.`
        )
      )
    }
  }
  return warnings
}

/**
 * Advanced/Hybrid abilities require 6 Core abilities including a complete
 * core tree (rules: "6 Core abilities incl. all 3 in the linked tree").
 */
function checkAdvancedGate(after: PilotSnapshot): SoftWarning[] {
  const advanced = after.abilities.filter(a => a.tier === 'advanced')
  const first = advanced[0]
  if (!first) return []
  const coreCount = tierCount(after.abilities, 'core')
  if (coreCount >= 6 && hasCompleteCoreTree(after.abilities)) return []
  return [
    warn(
      'ADVANCED_ABILITY_PREREQUISITE',
      `"${abilityLabel(first)}" is an Advanced/Hybrid ability — it normally requires ` +
        `6 Core Abilities including a complete core tree (this Pilot has ${coreCount}).`
    )
  ]
}

/** Legendary abilities require 6 Core + 3 Advanced/Hybrid abilities. */
function checkLegendaryGate(after: PilotSnapshot): SoftWarning[] {
  const legendary = after.abilities.filter(a => a.tier === 'legendary')
  const firstLegendary = legendary[0]
  if (!firstLegendary) return []
  const warnings: SoftWarning[] = []
  const coreCount = tierCount(after.abilities, 'core')
  const advancedCount = tierCount(after.abilities, 'advanced')
  if (coreCount < 6 || advancedCount < 3) {
    warnings.push(
      warn(
        'LEGENDARY_ABILITY_PREREQUISITE',
        `"${abilityLabel(firstLegendary)}" is a Legendary ability — it normally requires ` +
          `6 Core and 3 Advanced/Hybrid abilities (this Pilot has ${coreCount} core, ` +
          `${advancedCount} advanced).`
      )
    )
  }
  if (legendary.length > 1) {
    warnings.push(
      warn(
        'ONE_LEGENDARY_LIMIT',
        `This Pilot has ${legendary.length} Legendary abilities; the rules allow at most one — ever.`
      )
    )
  }
  return warnings
}

/**
 * Switching to an Advanced/Hybrid specialisation class normally requires the
 * 6-core gate. Only warns when the class CHANGED to advanced-hybrid in this
 * edit — an already-specialised pilot is not nagged on every save.
 */
function checkClassPrerequisite(before: PilotSnapshot, after: PilotSnapshot): SoftWarning[] {
  if (after.classTier !== 'advanced-hybrid') return []
  if (before.classTier === 'advanced-hybrid') return []
  const coreCount = tierCount(after.abilities, 'core')
  if (coreCount >= 6 && hasCompleteCoreTree(after.abilities)) return []
  return [
    warn(
      'CLASS_PREREQUISITE',
      `${after.className ?? 'This specialisation'} is an Advanced/Hybrid class — it normally ` +
        `requires 6 Core Abilities including a complete core tree (this Pilot has ${coreCount}).`
    )
  ]
}

/**
 * The pilot ability soft cap: 10 abilities, 12 for Salvager.
 * The schema does not cap the array — exceeding the rules cap is a soft
 * warning, never a parse failure or a blocked save.
 *
 * These are the FALLBACK, not the source. Every class record carries its
 * own `maxAbilities`, and `PilotSnapshot.maxAbilities` passes it through — so a
 * resolvable class is capped by its own data. They stay for a snapshot whose
 * class did not resolve, and because they are public API.
 */
export const PILOT_ABILITY_CAP = 10
export const SALVAGER_ABILITY_CAP = 12

/**
 * Warn when a pilot's ability count exceeds the rules cap
 * (10, or 12 for Salvager — Core trees only).
 */
function checkAbilityCountCap(after: PilotSnapshot): SoftWarning[] {
  const cap = after.maxAbilities ?? (after.isSalvager ? SALVAGER_ABILITY_CAP : PILOT_ABILITY_CAP)
  if (after.abilities.length <= cap) return []
  return [
    warn(
      'PILOT_ABILITY_CAP_EXCEEDED',
      `This Pilot has ${after.abilities.length} abilities; the rules cap is ${cap}` +
        `${after.isSalvager ? ' (Salvager)' : ''}.`
    )
  ]
}

// ---------------------------------------------------------------------------
// Mech warning checks
// ---------------------------------------------------------------------------

/**
 * Warn when a system that another system depends on is being removed.
 *
 * Dependency information comes from the `requires` field on `SystemSnapshot`.
 * If system A requires system B, removing B while A is still installed is a
 * soft warning (not a hard block — house rules and edge cases exist).
 */
function checkSystemDependencies(before: MechSnapshot, after: MechSnapshot): SoftWarning[] {
  const warnings: SoftWarning[] = []

  const afterRefs = new Set(after.systems.map(s => s.ref))
  const removedRefs = new Set(before.systems.filter(s => !afterRefs.has(s.ref)).map(s => s.ref))

  if (removedRefs.size === 0) return warnings

  for (const remaining of after.systems) {
    if (!remaining.requires) continue
    for (const dep of remaining.requires) {
      if (removedRefs.has(dep)) {
        warnings.push(
          warn(
            'SYSTEM_DEPENDENCY_REMOVED',
            `"${remaining.ref}" depends on "${dep}", which was removed from this Mech.`
          )
        )
      }
    }
  }

  return warnings
}

/**
 * Warn when a tech level is being downgraded without a scrap refund recorded.
 *
 * SRD downgrade rules are intentionally permissive (soft), but the application
 * should alert the player that they may be entitled to a scrap refund.
 */
function checkTechLevelDowngrade(context: SoftWarningContext): SoftWarning[] {
  if (!context.techLevelDowngraded) return []

  const warnings: SoftWarning[] = [
    warn(
      'TECH_LEVEL_DOWNGRADE',
      'Tech Level is being reduced. Per the rules, a scrap refund may be applicable.'
    )
  ]

  if (context.scrapRefundSkipped) {
    warnings.push(
      warn(
        'TECH_LEVEL_DOWNGRADE_NO_REFUND',
        'Downgrading Tech Level without issuing a scrap refund. Confirm this is intentional.'
      )
    )
  }

  return warnings
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Evaluate soft warnings for a pilot edit.
 *
 * Documented cases (all advisory, never blocking):
 * - Tree order violated (level n taken without the levels below it)
 * - Advanced/Hybrid ability without the 6-core gate
 * - Legendary ability without 6 core + 3 advanced; more than one Legendary
 * - Class switched to Advanced/Hybrid without the 6-core gate
 * - Ability count beyond the rules cap (10 / Salvager 12)
 *
 * Returns an empty array when no warnings apply.
 */
export function evaluatePilotWarnings(
  snapshot: EditSnapshot<PilotSnapshot>,
  context: SoftWarningContext
): SoftWarning[] {
  const warnings: SoftWarning[] = []
  warnings.push(...checkTreeOrder(snapshot.after))
  warnings.push(...checkAdvancedGate(snapshot.after))
  warnings.push(...checkLegendaryGate(snapshot.after))
  warnings.push(...checkClassPrerequisite(snapshot.before, snapshot.after))
  warnings.push(...checkAbilityCountCap(snapshot.after))
  warnings.push(...checkTechLevelDowngrade(context))
  return warnings
}

/**
 * Evaluate soft warnings for a mech edit.
 *
 * Documented cases:
 * - A system that another system depends on is being removed
 * - Tech level is being downgraded (optionally: without a scrap refund)
 *
 * Returns an empty array when no warnings apply.
 */
export function evaluateMechWarnings(
  snapshot: EditSnapshot<MechSnapshot>,
  context: SoftWarningContext
): SoftWarning[] {
  const warnings: SoftWarning[] = []
  warnings.push(...checkSystemDependencies(snapshot.before, snapshot.after))
  warnings.push(...checkTechLevelDowngrade(context))
  return warnings
}

/**
 * Unified entry point for soft-warning evaluation.
 *
 * Dispatches to the appropriate entity-specific evaluator based on
 * `context.entityType`. For 'pilot', `before`/`after` must be `PilotSnapshot`.
 * For 'mech', they must be `MechSnapshot`. For 'crawler', only the
 * tech-level downgrade check applies (crawler-specific rules beyond it are not
 * enforced yet).
 *
 * When `entityType` is 'crawler', pass any object satisfying `MechSnapshot`
 * (only the `techLevel` field is read; `systems` can be an empty array).
 *
 * Returns an empty array when no warnings apply.
 */
export function evaluateSoftWarnings(
  before: PilotSnapshot | MechSnapshot,
  after: PilotSnapshot | MechSnapshot,
  context: SoftWarningContext
): SoftWarning[] {
  const snapshot = { before, after }

  switch (context.entityType) {
    case 'pilot':
      return evaluatePilotWarnings(snapshot as EditSnapshot<PilotSnapshot>, context)
    case 'mech':
      return evaluateMechWarnings(snapshot as EditSnapshot<MechSnapshot>, context)
    case 'crawler':
      // Crawler-specific rules beyond the tech-level downgrade are not enforced yet.
      return checkTechLevelDowngrade(context)
    default: {
      // Exhaustiveness guard — TypeScript will catch this at compile time if
      // a new entityType is added without a corresponding case.
      const _unreachable: never = context.entityType
      return _unreachable
    }
  }
}
