/**
 * Structural type aliases for the rules module.
 *
 * These types describe the SHAPE of entities that the rule utilities consume.
 * They are intentionally defined here as plain structural types (not imported
 * from any app's Zod schemas) so this module has no dependency on any
 * consumer app — ADR-006 (pure rules logic lives in this package). A
 * consumer's Zod-inferred types (e.g. The app's `src/lib/schemas/`) satisfy
 * these structural shapes automatically (TypeScript's structural type system
 * ensures compatibility at call sites); this module never imports them back.
 */

/**
 * Tech level — matches salvageunion-reference's `TechLevelSchema`: the numeric
 * tiers 1–6 plus the two non-numeric equipment tiers 'B' (Bio) and 'N' (Nanite),
 * and 'C' (Crawler), the class-granted gear's: your Union Crawler's Tech Level.
 * Per the Core Book "TECH LEVELS" box (p.3), TECH 6 covers "BIO AND NANITE TECH";
 * Bio/Nanite systems & modules exist in the catalog and must be selectable.
 */
export type TechLevel = 1 | 2 | 3 | 4 | 5 | 6 | 'B' | 'N' | 'C'

/** The numeric Tech Levels, in order: the one home for the 1–6 range (Scrap pool buckets, steppers). */
export const NUMERIC_TECH_LEVELS = [1, 2, 3, 4, 5, 6] as const

/** One of the numeric Tech Levels. */
export type NumericTechLevel = (typeof NUMERIC_TECH_LEVELS)[number]

/** The highest numeric Tech Level. */
export const TECH_LEVEL_MAX: NumericTechLevel = 6

/** Whether `tl` is one of the numeric Tech Levels (an integer 1–6). */
export function isNumericTechLevel(tl: number): tl is NumericTechLevel {
  return NUMERIC_TECH_LEVELS.some(t => t === tl)
}

/**
 * A system installed on a mech, identified by a name reference into the
 * `salvageunion-reference` Systems dataset.
 *
 * `slotCost` may be explicitly overridden (e.g. by a chassis ability). When
 * absent the utility looks up the canonical `slotsRequired` from the dataset.
 */
type MechSystemSlot = {
  /** Name reference — must match a system name in salvageunion-reference */
  ref: string
  /** Override for slot cost; defaults to the reference data's slotsRequired */
  slotCost?: number
}

/**
 * A module installed on a mech, identified by a name reference into the
 * `salvageunion-reference` Modules dataset.
 */
type MechModuleSlot = {
  /** Name reference — must match a module name in salvageunion-reference */
  ref: string
  /** Override for slot cost; defaults to the reference data's slotsRequired */
  slotCost?: number
}

/**
 * Minimal mech shape consumed by `computeMechCapacity`.
 * The `chassisRef` must match a chassis name in salvageunion-reference.
 */
export type MechInput = {
  chassisRef: string
  systems: MechSystemSlot[]
  modules: MechModuleSlot[]
}

/**
 * Discriminated union of capacity violations.
 */
export type CapacityViolation =
  | {
      kind: 'system-over-slots'
      message: string
      details: { used: number; max: number }
    }
  | {
      kind: 'module-over-slots'
      message: string
      details: { used: number; max: number }
    }
  | {
      kind: 'chassis-not-found'
      message: string
      details: { chassisRef: string }
    }

/**
 * Result of `computeMechCapacity`.
 */
export type MechCapacityResult = {
  systemSlotsUsed: number
  systemSlotsMax: number
  moduleSlotsUsed: number
  moduleSlotsMax: number
  violations: CapacityViolation[]
  /**
   * Set when the loadout is a pattern the book prints over its chassis's
   * slots (`AS_PRINTED_OVERFLOW`), or one of its lines still is: `systems`
   * and `modules` say which lines are the book's own lists. An over-slot
   * count on such a line is the book's, reported here rather than as a
   * violation; the other line is counted as any loadout's is.
   */
  asPrinted?: { pattern: string; cite: string; systems: boolean; modules: boolean }
}

/**
 * Minimal item shape consumed by `scrapCostFor`.
 * Any SU entity with a salvageValue and techLevel satisfies this.
 */
export type ScrapableItem = {
  salvageValue: number
  techLevel: TechLevel
}

/**
 * Severity of a soft warning.
 */
type SoftWarningSeverity = 'info' | 'warn'

/**
 * A non-blocking rule violation surfaced at save time.
 *
 * Soft warnings do not prevent saving. The user sees them in a
 * confirm-and-proceed dialog and may dismiss them.
 */
export type SoftWarning = {
  code: string
  message: string
  severity: SoftWarningSeverity
}

/**
 * Tier of an ability tree (advancement rules):
 * - core: a class's three core trees (Salvager: any core tree)
 * - advanced: an Advanced/Hybrid specialisation tree (2 TP, gated on 6 core)
 * - legendary: a Legendary tree (3 TP, gated on 6 core + 3 advanced; max one)
 */
export type AbilityTier = 'core' | 'advanced' | 'legendary'

/**
 * Minimal ability shape for soft-warning checks. `tree`/`level`/`tier` are
 * resolved from salvageunion-reference by `enrichPilotSnapshot`; checks that
 * need them no-op when they are absent (un-enriched snapshots).
 */
export type AbilityInput = {
  ref: string
  /** Display name for warning messages (defaults to ref). */
  name?: string
  /** Ability tree this ability belongs to, if known. */
  tree?: string
  /** Tree level (1–3 numeric; 'L' legendary, 'G' general), if known. */
  level?: number | 'L' | 'G'
  /** Tier classification of the ability's tree, if known. */
  tier?: AbilityTier
}

/**
 * Minimal pilot shape consumed by `evaluateSoftWarnings`.
 */
export type PilotSnapshot = {
  abilities: AbilityInput[]
  /**
   * True when the pilot's class is Salvager — raises the ability soft cap
   * from 10 to 12 (Core trees only, per the core rules).
   */
  isSalvager?: boolean
  /**
   * The class's own ability cap, read from the dataset.
   *
   * Preferred over the `PILOT_ABILITY_CAP` / `SALVAGER_ABILITY_CAP` constants,
   * which duplicate values the class records already carry — every class record
   * now states its own `maxAbilities`, so the cap is data rather than a
   * hardcoded pair plus a name-string test. The constants remain the fallback
   * for a snapshot built without a resolvable class.
   */
  maxAbilities?: number
  /**
   * 'base' for the six core classes; 'advanced-hybrid' for an Advanced or
   * Hybrid specialisation class. Undefined when unresolvable.
   */
  classTier?: 'base' | 'advanced-hybrid'
  /** Class display name for warning messages, if known. */
  className?: string
}

/**
 * Minimal system shape for soft-warning dependency checks.
 */
type SystemSnapshot = {
  ref: string
  /** Other system refs this system depends on (if known) */
  requires?: string[]
}

/**
 * Minimal mech shape consumed by `evaluateSoftWarnings`.
 */
export type MechSnapshot = {
  techLevel?: TechLevel
  systems: SystemSnapshot[]
}

/**
 * Context object passed to `evaluateSoftWarnings`.
 * Describes what was changed and who is being saved.
 */
export type SoftWarningContext = {
  /** Type of entity being saved */
  entityType: 'pilot' | 'mech' | 'crawler'
  /** Is this a downgrade in tech level? */
  techLevelDowngraded?: boolean
  /**
   * If a scrap refund was expected but not issued on TL downgrade.
   * Set to true when the edit skips the refund step.
   */
  scrapRefundSkipped?: boolean
}

/**
 * Before/after snapshot pair consumed by `evaluateSoftWarnings`.
 */
export type EditSnapshot<T> = {
  before: T
  after: T
}

// ---------------------------------------------------------------------------
// Heat Check / Reactor Overload structural types (moved with heatCheck.ts's
// pure functions; see ./heatCheck.ts). Small outcome shapes, never stored on
// a unit (ADR-006).
// ---------------------------------------------------------------------------

/** A function that returns an integer die roll in [1, sides]. Injectable. */
export type Roll = (sides: number) => number

/**
 * Reactor Overload outcome categories (Core Book p.235, the Reactor Overload
 * Table; the book's row titles in brackets).
 *   1     → meltdown          (Reactor Overload)
 *   2-5   → system-destroyed  (System Overload)
 *   6-10  → module-destroyed  (Module Overload)
 *   11-19 → overheat          (Reactor Overheat)
 *   20    → overdrive         (Reactor Overdrive: a free additional action
 *                              this turn, or a free Push within 10 minutes)
 */
export type ReactorOverloadOutcome =
  | 'meltdown'
  | 'system-destroyed'
  | 'module-destroyed'
  | 'overheat'
  | 'overdrive'
  | BioOverloadOutcome

/**
 * The Bio-Chassis Overload Table's own bands (We Were Here First p.79), which
 * a Bio-Chassis rolls in place of Reactor Overload. Its 2-3, 6-8 and 20 rows
 * are the reactor's `system-destroyed`, `module-destroyed` and `overdrive`.
 *   1     → death-throes          (Death Throes: the Bio-Chassis is destroyed)
 *   4-5   → severe-pilot-overload (the Pilot suffers a Major Injury)
 *   9-10  → pilot-overload        (the Pilot suffers a Minor Injury)
 *   11-19 → bio-overload          (Vulnerable, cannot act for a Turn; the
 *                                  Pilot takes HP damage equal to current Heat)
 */
type BioOverloadOutcome =
  | 'death-throes'
  | 'severe-pilot-overload'
  | 'pilot-overload'
  | 'bio-overload'

/** Which table an overload rolls on: a mech's reactor, or a Bio-Chassis's own. */
export type OverloadTable = 'reactor' | 'bio'

/**
 * The result of a Heat Check (and any subsequent Reactor Overload roll), for
 * the roll's own read-out.
 */
type HeatCheckResult = {
  heatCheckRoll: number
  heatAtCheck: number
  overloaded: boolean
  overloadRoll?: number
  outcome?: ReactorOverloadOutcome
  /** ISO timestamp of when this check was rolled. */
  rolledAt: string
}

/**
 * The deterministic state changes a Heat Check produces. The caller applies
 * these as a patch to the mech. `requiresPlayerChoice` is true for the 2-5 /
 * 6-10 bands, signalling the UI to prompt the player to mark a System/Module
 * (this module never auto-picks one).
 */
export type HeatCheckEffect = {
  /** The result, for display. */
  result: HeatCheckResult
  /** New SP after applying overheat damage (only changes on 11-19). */
  nextSP: number
  /** True when the mech shuts down (11-19). */
  shutdown: boolean
  /** True when the mech becomes Vulnerable (11-19). */
  vulnerable: boolean
  /** True when the mech is destroyed (meltdown, roll 1). */
  destroyed: boolean
  /** True when the player must pick a System/Module to mark destroyed (2-5 / 6-10). */
  requiresPlayerChoice: boolean
  /** HP the Pilot takes (a Bio-Overload: the current Heat). Absent is none. */
  pilotDamage?: number
  /** The Injury the Pilot suffers (a Bio-Chassis's Pilot Overload rows). */
  pilotInjury?: 'minor' | 'major'
}

export type PushResult = {
  /** Heat after +2 (clamped to cap), before any overheat SP damage. */
  nextHeat: number
  /** The Heat Check performed at the new heat. */
  effect: HeatCheckEffect
}
