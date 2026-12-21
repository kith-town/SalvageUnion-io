/**
 * Derived maxima for all three entities.
 *
 * "Many maxima are derived, not fixed" (rules digest): store modifiers,
 * compute totals. This module is the single source for those computations.
 *
 *   Pilot:   maxHP = 10 + 2×(crawler tech − 1) + abilities
 *                     − Σ(minor injury: 1, major: 2)
 *            maxAP = 5 + 1×(crawler tech − 1) + abilities
 *   Mech:    max{SP,EP,Heat,Cargo} = chassis stat + abilities + installed items
 *   Crawler: maxSP = tech-level structurePoints (ORM) + the chosen TYPE's
 *            `max_sp_bonus` mutations (Battle +5, applied at read)
 *
 * A Free-Edit pin (`max*Override`) replaces any of them (ADR-029).
 *
 * All functions are pure — no side effects, no async, no React. Parameter
 * types are small structural shapes (not full persisted records) — a
 * consumer's Zod-inferred Pilot/Mech/Crawler types (e.g. The app's
 * `src/lib/schemas/`) satisfy them automatically.
 */

import { SalvageUnionReference } from '../index'
import type { ActiveEffects, ResolvedContribution } from './contributions'
import { abilityContributions, installedContributions, sumContributions } from './contributions'
import { crawlerMaxSpBonus } from './creation'
import { resolveChassisRef, resolveCrawlerRef } from './resolveRefs'
import { TECH_LEVEL_MAX } from './types'

// ---------------------------------------------------------------------------
// Pilot
// ---------------------------------------------------------------------------

/**
 * Base pilot stats per the core rules (10 HP / 5 AP / 6 inventory slots).
 * These are NOT in the reference data — class records do not encode them —
 * so they live here as the named baseline the derivations build on.
 */
export const PILOT_BASE_HP = 10
export const PILOT_BASE_AP = 5
export const PILOT_BASE_INVENTORY_SLOTS = 6

/**
 * Resolve a stored POOL value — HP, SP, AP, EP — to what should be displayed
 * or acted on.
 *
 * The rule, stated once: **an unset pool means FULL**, and a stored value is
 * clamped to the current maximum. A fresh pilot has no `currentHP` because
 * nothing has damaged them yet, not because they are at zero; and a max that
 * has since dropped (an injury, a lost system) must not leave a stored value
 * above it.
 *
 * This existed as `Math.min(x.currentHP ?? maxHP, maxHP)` written out at ~40
 * call sites across the app and once more in the Discord bot, with no shared
 * definition anywhere. It is one keystroke wide: drop the `?? maxHP` and a
 * healthy pilot renders at 0 HP; the bot's own comment records the same worry
 * ("would render a fresh, undamaged crew as wiped out").
 *
 *
 * @param current - The stored value, or `undefined` if never set
 * @param max - The current derived maximum
 * @returns The value to show, in `[0, max]`
 */
export function resolvePool(current: number | undefined, max: number): number {
  return Math.min(current ?? max, max)
}

/**
 * The same "unset means FULL" default, WITHOUT the clamp — for the starting
 * value of a WRITE.
 *
 * Reach for this when the number is about to be spent from or damaged, rather
 * than shown. {@link resolvePool} clamps to `max`, which is right for display
 * and wrong here for one specific reason: `max` is derived, and a derivation
 * can legitimately come back 0 when its inputs do not resolve — an unresolvable
 * `chassisRef` makes `mechMaxEP` 0, and `MechSheet-unresolved-chassis` exists
 * because that state is real. Clamping at that moment would write the player's
 * EP or SP to zero as a side effect of a lookup failure.
 *
 * Displaying a stale over-max number is recoverable. Writing one away is not.
 *
 * @param current - The stored value, or `undefined` if never set
 * @param max - The current derived maximum, used only as the default
 * @returns The stored value, or `max` if it was never set
 */
export function resolvePoolStart(current: number | undefined, max: number): number {
  return current ?? max
}

/**
 * Resolve a stored GAUGE value — Heat — to what should be displayed or acted on.
 *
 * The mirror of {@link resolvePool}, and the reason both exist: Heat inverts
 * the default. **An unset gauge means EMPTY**, because a mech that has done
 * nothing is cold, not overheating. Getting this backwards puts a fresh mech at
 * its Heat Capacity, one roll from a Reactor Overload.
 *
 * That inversion was also hand-carried at every call site (`?? 0` rather than
 * `?? max`), which is exactly why it is worth naming: the two rules look alike
 * and mean opposite things.
 *
 * `max` is optional because a gauge is often read as the STARTING POINT for
 * arithmetic ("current heat, plus what this action costs") rather than for
 * display, and clamping before the addition would be wrong. Omit it to get the
 * default without a ceiling; pass it wherever the value is shown.
 *
 * @param current - The stored value, or `undefined` if never set
 * @param max - The current derived capacity, if the value is being displayed
 * @returns The value, in `[0, max]` when a max is given
 */
export function resolveGauge(current: number | undefined, max?: number): number {
  const value = current ?? 0
  return max === undefined ? value : Math.min(value, max)
}

/** A single pilot injury: minor −1 max HP, major −2. */
type Injury = { severity: 'minor' | 'major'; note: string }

type PilotDerivationInput = {
  /** Ability refs the pilot holds — the source of ability contributions (ADR-029). */
  abilities?: string[]
  /**
   * The pilot's EFFECTIVE crawler Tech Level (1–6) — the source of the Stat
   * Training bonus (see `pilotStatTrainingContributions`). In the app this is
   * `resolveEffectiveCrawlerLevel`: the linked crawler's tech level, else the
   * pilot's manual `crawlerLevel`. Absent = Tech 1 = no bonus.
   *
   * Deliberately NOT named `crawlerLevel`, which is a field on the app's persisted
   * Pilot: passing a pilot record straight through would then silently pick up
   * the manual fallback and ignore a linked crawler. Callers set this explicitly.
   */
  crawlerTechLevel?: number
  injuries?: Injury[]
  maxHpOverride?: number
  maxApOverride?: number
  maxInventorySlotsOverride?: number
}

/** Total max-HP penalty from injuries: minor −1, major −2. */
export function injuryMaxHpPenalty(injuries: Injury[] | undefined): number {
  return (injuries ?? []).reduce((sum, injury) => sum + (injury.severity === 'major' ? 2 : 1), 0)
}

/** Stat Training per Pilot Bay tier above Tech 1 (Pilot Bay, "Stat Training"). */
const STAT_TRAINING_HP_PER_TIER = 2
const STAT_TRAINING_AP_PER_TIER = 1

/**
 * Stat Training as a named provenance line — "Crawler Tech 3 +4" (HP).
 *
 * RULES: the Pilot Bay's "Stat Training" grants a one-off +2 HP / +1 AP for
 * training during Downtime in each of a Tech 2..6 Pilot Bay, in order.
 *
 * The tools read that rule through the crawler: the
 * bonus is ALWAYS derived from the crawler's tech level — +2 HP and +1 AP per
 * tier above Tech 1 — with no per-pilot record of which tiers were actually
 * trained. A pilot aboard a Tech 3 crawler reads 14 HP / 7 AP whether or not
 * they spent a Downtime in its Pilot Bay, and moving to a lower-tier crawler
 * lowers the maximum again. A table that tracks training strictly can correct
 * it with the absolute pin.
 *
 * Tech 1 (or no level) contributes nothing, so the line is omitted. A level
 * outside 1..6 is clamped into it rather than trusted.
 */
function pilotStatTrainingContributions(
  crawlerTechLevel: number | undefined,
  stat: 'maxHp' | 'maxAp'
): ResolvedContribution[] {
  if (crawlerTechLevel === undefined || !Number.isFinite(crawlerTechLevel)) return []
  const tech = Math.min(TECH_LEVEL_MAX, Math.max(1, Math.trunc(crawlerTechLevel)))
  const tiers = tech - 1
  if (tiers === 0) return []
  const perTier = stat === 'maxHp' ? STAT_TRAINING_HP_PER_TIER : STAT_TRAINING_AP_PER_TIER
  return [
    {
      source: `Crawler Tech ${tech}`,
      ref: 'Pilot Bay',
      stat,
      amount: perTier * tiers,
      copies: 1
    }
  ]
}

/**
 * Derived max HP. Can legitimately reach 0 or below — that is the dead state
 * ("if Max HP reaches 0 the Pilot dies") and is surfaced by
 * isPilotDead(), not clamped away here.
 */
export function pilotMaxHPParts(pilot: PilotDerivationInput): StatBreakdown {
  // The injury penalty rides in `installed` — it is a rules-sourced
  // contribution, just a negative one, and is derived from `injuries` so
  // healing restores max HP with no bookkeeping.
  const hpSources = [
    ...pilotStatTrainingContributions(pilot.crawlerTechLevel, 'maxHp'),
    ...abilityContributions(pilot.abilities, 'pilot', 'maxHp')
  ]
  const sourcedHp = sumContributions(hpSources)
  const parts = breakdownOf(
    PILOT_BASE_HP,
    -injuryMaxHpPenalty(pilot.injuries),
    pilot.maxHpOverride,
    hpSources
  )
  // Max HP may legitimately reach 0 or below — that is the dead state,
  // surfaced by isPilotDead() rather than clamped away. Recompute
  // unfloored so a lethal injury total is not hidden behind breakdownOf's floor.
  if (parts.overridden) return parts
  const unfloored = PILOT_BASE_HP - injuryMaxHpPenalty(pilot.injuries) + sourcedHp
  return { ...parts, derived: unfloored, total: unfloored }
}

export function pilotMaxHP(pilot: PilotDerivationInput): number {
  return pilotMaxHPParts(pilot).total
}

/** Derived max AP: base 5 + Stat Training (crawler tier) + abilities. */
export function pilotMaxAPParts(pilot: PilotDerivationInput): StatBreakdown {
  return breakdownOf(PILOT_BASE_AP, 0, pilot.maxApOverride, [
    ...pilotStatTrainingContributions(pilot.crawlerTechLevel, 'maxAp'),
    ...abilityContributions(pilot.abilities, 'pilot', 'maxAp')
  ])
}

export function pilotMaxAP(pilot: PilotDerivationInput): number {
  return pilotMaxAPParts(pilot).total
}

/**
 * Derived pilot inventory capacity (6 base) + ability contributions
 * (Beefcake +4), with the
 * same absolute `maxInventorySlotsOverride` pin HP and AP already honour.
 *
 * This lived in the app sheet as a bare number with no provenance and no
 * override path, which meant `maxInventorySlotsOverride` — a field that has been
 * in the app's persisted Pilot schema all along — was read by nothing: a Free-Edit
 * pin wrote a value the gauge then ignored. Deriving it here, through the same
 * `breakdownOf` as every other maximum, is what makes the pin take effect and
 * gives the provenance panel a per-ability line instead of an anonymous total.
 */
export function pilotMaxInventorySlotsParts(pilot: PilotDerivationInput): StatBreakdown {
  return breakdownOf(
    PILOT_BASE_INVENTORY_SLOTS,
    0,
    pilot.maxInventorySlotsOverride,
    abilityContributions(pilot.abilities, 'pilot', 'inventorySlots')
  )
}

export function pilotMaxInventorySlots(pilot: PilotDerivationInput): number {
  return pilotMaxInventorySlotsParts(pilot).total
}

/** Dead-state check: derived max HP ≤ 0 means the pilot is dead. */
export function isPilotDead(pilot: PilotDerivationInput): boolean {
  return pilotMaxHP(pilot) <= 0
}

// ---------------------------------------------------------------------------
// Mech
// ---------------------------------------------------------------------------

/** The chassis stats the mech derivations need (resolved from the ORM by ref). */
export type ChassisStats = {
  structurePoints?: number
  energyPoints?: number
  heatCapacity?: number
  cargoCapacity?: number
  /** Slot counts — read by `fromStat` contributions (Hull Magnetiser). */
  systemSlots?: number
  moduleSlots?: number
}

type MechDerivationInput = {
  chassisRef: string
  maxSpOverride?: number
  maxEpOverride?: number
  maxHeatOverride?: number
  maxCargoOverride?: number
  // Absent means "no installed bonuses to sum": the derivation falls back to
  // the chassis stat.
  systems?: string[]
  modules?: string[]
}

/**
 * The pilot whose abilities contribute to the mech they are piloting.
 *
 * Beefcake is a PILOT ability that raises the piloted MECH's Max SP and Cargo,
 * so a mech's maxima cannot be derived from the mech alone. Optional: a mech
 * with no pilot in scope simply gets no ability contributions, which is what an
 * unlinked mech should show.
 */
export type PilotingContext = {
  abilities?: string[]
  /** The mech's Tech Level, for `perTechLevel` amounts (Beefcake's 3+X). */
  techLevel?: number
  /**
   * Which `duration: 'activated'` contributions are switched on right now.
   * Ephemeral play state, never persisted — an activated effect that is
   * off contributes nothing, exactly as if it were absent.
   */
  active?: ActiveEffects
}

/**
 * How a derived maximum was arrived at (ADR-029).
 *
 * `derived` is what the rules produce: base + installed bonuses, floored at 0. `override` is an absolute Free-Edit pin
 * (ADR-022 amendment); when it differs from the derived value it REPLACES it
 * rather than adding to it, and `derived` is retained so the sheet can render
 * an "overridden from N" callout and revert to it.
 *
 * `total` is what a surface should display.
 */
export type StatBreakdown = {
  /** The rules baseline before anything is added (chassis stat, tech-level SP, a constant). */
  base: number
  /**
   * An ANONYMOUS rules-sourced addend — one aggregate line in the provenance
   * panel, with no per-item attribution. Two stats still use it: the pilot's
   * injury penalty (a negative contribution derived from `injuries`) and the
   * crawler's type `max_sp_bonus`. Installed systems/modules arrive through
   * `sources` instead, per item and by name ("Heat Sink +1").
   */
  installed: number
  /**
   * Contributions that know their own source (ADR-029) — an ability, by name.
   * Rendered as one labelled line each, so "Beefcake +7" is never mislabelled as
   * installed hardware.
   */
  sources: ResolvedContribution[]
  /** base + installed + sources, floored at 0. Always computed, even when pinned. */
  derived: number
  /** The absolute pin in effect — present exactly when `overridden` is. */
  override?: number
  /** What to display: the pin when overridden, else `derived`. */
  total: number
  /**
   * True when a stored pin differs from `derived` — THE override flag (ADR-022
   * amendment). Every override surface reads it and nothing re-derives it: the
   * override colour, the `*` marker, the ↺ revert, the "overridden from N"
   * caption and the ledger's Derived/Override lines. A gauge that compared two
   * numbers instead disagreed with the ledger on exactly the case below.
   *
   * A pin EQUAL to `derived` is not an override: it adds +0, so it is not a
   * modification ("If a bonus would provide +0, nullify it for the purposes of
   * modification"). That happens when upgrades catch up with a pin. The pin
   * stays stored — it is still the player's absolute pin, so a derivation that
   * later moves past it makes it a modification again, flagged and revertible —
   * but while it adds nothing it reads exactly like the derived value it equals.
   */
  overridden: boolean
}

/**
 * Whether a stored pin modifies the derivation at all (see
 * `StatBreakdown.overridden`). Compared as displayed — both floored at 0 — so a
 * pin of 0 on a stat that derives to 0 (or, for a dead pilot, below it) adds
 * nothing either.
 */
function pinModifies(pin: number, derived: number): boolean {
  return Math.max(0, pin) !== Math.max(0, derived)
}

/**
 * What a Free-Edit write should store when the player types `next` as a
 * maximum: the pin, or `undefined` when `next` is what the rules already derive.
 *
 * The write-time half of the zero-delta rule `breakdownOf` applies at read time,
 * built on the same predicate so the two cannot drift: a pin equal to the
 * derivation is not an override, so it is never written — typing the derived
 * value back in is how a player deletes one.
 */
export function pinFor(next: number, parts: Pick<StatBreakdown, 'derived'>): number | undefined {
  return pinModifies(next, parts.derived) ? next : undefined
}

/** Assemble a breakdown, applying the pin last so `derived` is always retained. */
export function breakdownOf(
  base: number,
  installed: number,
  override?: number,
  sources: ResolvedContribution[] = []
): StatBreakdown {
  const derived = Math.max(0, base + installed + sumContributions(sources))
  const overridden = typeof override === 'number' && pinModifies(override, derived)
  return {
    base,
    installed,
    sources,
    derived,
    ...(overridden ? { override } : {}),
    total: overridden ? Math.max(0, override) : derived,
    overridden
  }
}

function resolveChassis(mech: MechDerivationInput, chassis?: ChassisStats | null): ChassisStats {
  return chassis ?? resolveChassisRef(mech.chassisRef) ?? {}
}

/**
 * Derived mech maxima: chassis stat + every declared
 * `contribution` from the pilot's abilities and the mech's installed
 * systems/modules (heat sinks, capacitance banks, holds),
 * each counted per installed copy and attributed by name. Pass a pre-resolved
 * `chassis` to avoid repeated ORM lookups; floored at 0 so a negative total
 * never produces a negative maximum. `contributions` is the only numeric
 * encoding.
 */
/** The mech stats `mechStatParts` derives: chassis key, then its stored pin. */
const MECH_STAT_FIELDS = {
  structurePoints: 'maxSpOverride',
  energyPoints: 'maxEpOverride',
  heatCapacity: 'maxHeatOverride',
  cargoCapacity: 'maxCargoOverride'
} as const

/** One table-driven mech breakdown: chassis stat, pin, ability and installed contributions. */
function mechStatParts(
  stat: keyof typeof MECH_STAT_FIELDS,
  mech: MechDerivationInput,
  chassis?: ChassisStats | null,
  pilot?: PilotingContext
): StatBreakdown {
  const c = resolveChassis(mech, chassis)
  const override = MECH_STAT_FIELDS[stat]
  const { techLevel, active, abilities } = pilot ?? {}
  const installed = [...(mech.systems ?? []), ...(mech.modules ?? [])]
  // The System Slot Value is the bare chassis's: heads widen the slot budget
  // (`computeMechCapacity`), never this stat.
  const stats = { systemSlots: c.systemSlots ?? 0, moduleSlots: c.moduleSlots ?? 0 }
  return breakdownOf(c[stat] ?? 0, 0, mech[override], [
    ...abilityContributions(abilities, 'pilotedMech', stat, techLevel, active),
    ...installedContributions(installed, stat, { techLevel, active, stats })
  ])
}

export function mechMaxSPParts(
  m: MechDerivationInput,
  c?: ChassisStats | null,
  p?: PilotingContext
) {
  return mechStatParts('structurePoints', m, c, p)
}

export function mechMaxEPParts(
  m: MechDerivationInput,
  c?: ChassisStats | null,
  p?: PilotingContext
) {
  return mechStatParts('energyPoints', m, c, p)
}

export function mechMaxHeatParts(
  m: MechDerivationInput,
  c?: ChassisStats | null,
  p?: PilotingContext
) {
  return mechStatParts('heatCapacity', m, c, p)
}

export function mechMaxCargoParts(
  m: MechDerivationInput,
  c?: ChassisStats | null,
  p?: PilotingContext
) {
  return mechStatParts('cargoCapacity', m, c, p)
}

// The scalar forms every existing call site uses. Thin `.total` wrappers so the
// breakdown could be introduced without touching ~40 callers (ADR-029).
export function mechMaxSP(
  mech: MechDerivationInput,
  chassis?: ChassisStats | null,
  pilot?: PilotingContext
): number {
  return mechMaxSPParts(mech, chassis, pilot).total
}

export function mechMaxEP(
  mech: MechDerivationInput,
  chassis?: ChassisStats | null,
  pilot?: PilotingContext
): number {
  return mechMaxEPParts(mech, chassis, pilot).total
}

export function mechMaxHeat(
  mech: MechDerivationInput,
  chassis?: ChassisStats | null,
  pilot?: PilotingContext
): number {
  return mechMaxHeatParts(mech, chassis, pilot).total
}

export function mechMaxCargo(
  mech: MechDerivationInput,
  chassis?: ChassisStats | null,
  pilot?: PilotingContext
): number {
  return mechMaxCargoParts(mech, chassis, pilot).total
}

// ---------------------------------------------------------------------------
// Crawler
// ---------------------------------------------------------------------------

type CrawlerDerivationInput = {
  /** The Tech Level, 1-6; undefined (or out of range) derives a base of 0. */
  techLevel: number | undefined
  maxSpOverride?: number
  /**
   * Chosen crawler-type slug — the type's stored
   * `max_sp_bonus` mutations (Battle +5) apply AT READ, so the record keeps
   * the BARE tech-level value and type swaps re-derive in both directions.
   * Absent/unresolvable = no type bonus.
   */
  type?: string
}

/**
 * A stored crawler Tech Level as a number: the number itself, or the digits of
 * the `"tech-3"` slug a body saved before it became a number carries.
 * Undefined for anything else. Only a reader of an unparsed body needs this;
 * a parsed crawler's `techLevel` is already a number.
 */
export function parseCrawlerTechLevel(techLevel: unknown): number | undefined {
  if (typeof techLevel === 'number') return Number.isInteger(techLevel) ? techLevel : undefined
  if (typeof techLevel !== 'string') return undefined
  const digits = techLevel.replace(/[^0-9]/g, '')
  return digits.length === 0 ? undefined : Number.parseInt(digits, 10)
}

/**
 * The type's stored `max_sp_bonus` mutations, resolved by slug. A missing
 * `crawlers` catalog (not yet preloaded) or an unresolvable ref contributes 0
 * rather than throwing.
 */
function crawlerTypeMaxSpBonus(typeRef: string | undefined): number {
  if (!typeRef) return 0
  try {
    return crawlerMaxSpBonus(resolveCrawlerRef(typeRef)?.mutations)
  } catch {
    return 0
  }
}

/** The additive parts of a crawler's derived max SP (and their total). */
export type CrawlerMaxSPParts = StatBreakdown & {
  /**
   * The chosen type's `max_sp_bonus` mutations, applied at read (Battle +5).
   * A named alias for `installed` — this stat's only rules-sourced contribution
   * — kept because the wizard's SP breakdown copy reads it by name.
   */
  typeBonus: number
}

/**
 * Derived crawler max SP, decomposed: the tech level's structurePoints from
 * the reference ORM, plus the chosen TYPE's stored `max_sp_bonus` mutations
 * applied AT READ (Battle Crawler +5 — the record stores the BARE tech-level
 * value, so type swaps re-derive correctly both ways). Base resolves to 0 with
 * no Tech Level: the caller should surface that as a data problem rather than
 * rendering a silent 0-pip track.
 */
export function crawlerMaxSPParts(crawler: CrawlerDerivationInput): CrawlerMaxSPParts {
  const tl = crawler.techLevel
  const base =
    tl === undefined
      ? 0
      : (SalvageUnionReference.CrawlerTechLevels.find(t => t.techLevel === tl)?.structurePoints ??
        0)
  const typeBonus = crawlerTypeMaxSpBonus(crawler.type)
  const parts = breakdownOf(base, typeBonus, crawler.maxSpOverride)
  // `typeBonus` is this stat's rules-sourced contribution, so it maps onto
  // `installed`; the named alias is kept for the wizard's SP breakdown copy.
  return { ...parts, typeBonus }
}

/** Derived crawler max SP — `crawlerMaxSPParts(crawler).total`. */
export function crawlerMaxSP(crawler: CrawlerDerivationInput): number {
  return crawlerMaxSPParts(crawler).total
}
