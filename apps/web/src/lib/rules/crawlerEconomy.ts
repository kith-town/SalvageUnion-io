/**
 * Union Crawler economy actions.
 *
 * Salvage Union Core Book p.218-223 — the Downtime economy loop around the
 * crawler's shared scrap pool:
 *
 * - Upkeep (p.218): the tier's `upkeepCost` in Scrap of the crawler's Tech
 *   Level per Downtime. Upkeep paid in full credits the Upgrade Pool. Failing
 *   to pay triggers a d20 roll on the Crawler Deterioration Table (p.219).
 * - Deterioration Table (p.219): 20 nothing; 11-19 lose 5 SP; 6-10 the player
 *   CHOOSES a Bay to damage; 2-5 a random Bay is damaged; 1 both (5 SP + a
 *   random Bay).
 * - Upgrading (p.218-219): when the Upgrade Pool reaches the tech level's
 *   Upgrade Value (30× TL Scrap, `crawler-tech-levels.json`) the crawler may
 *   move to the next Tech Level; damaged Bays are repaired during the upgrade.
 *   Additional Scrap may be spent into the pool to accelerate.
 * - Trading Scrap (p.223): each piece of Scrap is worth its Tech Level and
 *   trades at fixed, exact-value rates (4× T1 → 1× T4; 3× T2 → 2× T3, …).
 *   A Damaged Trading Bay blocks Scrap trading and the availability roll.
 * - What the Trading Bay sells is `tradingBay.ts`.
 * - Restoring SP (p.220): 1 Scrap of the crawler's Tech Level or higher each.
 *
 * Every 'Scrap of its Tech Level or higher' payment (Upkeep, bay repair, mech
 * repair) follows one policy: draw from the lowest qualifying bucket upward,
 * and a short pool is advisory — it spends what it has, the shortfall is
 * named, and the action still goes through (`poolShortfall`, `drawFromPool`
 * with `partial`).
 *
 * This module is PURE: no React, no store, no real randomness — the d20 (and
 * the random-Bay pick) are injected via the shared `Roll` type so every
 * function is deterministic in tests. Per ADR-007 the deterministic outcomes
 * (SP loss, the random-Bay index) are computed for the caller to auto-apply;
 * the 6-10 "choose a Bay" band only raises `requiresPlayerChoice` — this
 * module never picks for the player.
 */

import type { Crawler, ScrapPool } from 'game-domain/schemas/crawler'
import type { Roll } from 'salvageunion-reference/rules'
import {
  crawlerMaxSP,
  crawlerTypeDowntimeUpgradeBonus,
  crawlerUpkeepCost,
  isNumericTechLevel,
  NUMERIC_TECH_LEVELS,
  nextTierUpgradeCost,
  resolvePoolStart
} from 'salvageunion-reference/rules'
import { addToScrapPool, scrapPoolBucket } from '../cargo/cargoTransfer'

// ---------------------------------------------------------------------------
// Pool draws (TL-or-higher, lowest bucket first)
// ---------------------------------------------------------------------------

/** One bucket's contribution to a pool draw. */
export type PoolDraw = { tl: number; count: number }

/** Total scrap available at `tl` or any higher bucket. */
export function poolAvailableAtOrAbove(pool: ScrapPool, tl: number): number {
  return NUMERIC_TECH_LEVELS.filter(t => t >= tl).reduce(
    (sum, t) => sum + scrapPoolBucket(pool, t),
    0
  )
}

/**
 * How much the pool is short of paying `cost` in Scrap of `tl` or higher
 * (0 = covered). Advisory: callers name it and still pay what they can.
 */
export function poolShortfall(pool: ScrapPool, tl: number, cost: number): number {
  return Math.max(0, cost - poolAvailableAtOrAbove(pool, tl))
}

/** A completed pool draw: the pool afterwards, and which buckets paid. */
export type PoolDrawResult = { pool: ScrapPool; draws: PoolDraw[] }

export type DrawFromPoolOptions = {
  /**
   * Spend whatever the qualifying buckets hold instead of refusing when they
   * cannot cover the full amount — the advisory payment policy Upkeep, bay
   * repair and mech repair share.
   *
   * Upgrade-Pool contributions and trades are all-or-nothing and leave this off.
   */
  partial?: boolean
}

/**
 * Draw `amount` scrap from the pool starting at the `tl` bucket and spilling
 * into higher buckets (the app's TL-or-higher payment convention). Returns
 * the new pool plus the per-bucket draws, or `null` when the pool can't
 * cover the full amount — unless `{ partial: true }`, which spends what it
 * can and therefore never returns `null`.
 */
export function drawFromPool(
  pool: ScrapPool,
  tl: number,
  amount: number,
  options: DrawFromPoolOptions & { partial: true }
): PoolDrawResult
export function drawFromPool(
  pool: ScrapPool,
  tl: number,
  amount: number,
  options?: DrawFromPoolOptions
): PoolDrawResult | null
export function drawFromPool(
  pool: ScrapPool,
  tl: number,
  amount: number,
  options: DrawFromPoolOptions = {}
): PoolDrawResult | null {
  if (amount <= 0) return { pool, draws: [] }
  if (!options.partial && poolAvailableAtOrAbove(pool, tl) < amount) return null
  let next = pool
  let remaining = amount
  const draws: PoolDraw[] = []
  for (const t of NUMERIC_TECH_LEVELS) {
    if (t < tl || remaining <= 0) continue
    const take = Math.min(scrapPoolBucket(next, t), remaining)
    if (take > 0) {
      next = addToScrapPool(next, t, -take)
      remaining -= take
      draws.push({ tl: t, count: take })
    }
  }
  return { pool: next, draws }
}

/** A draw's Scrap back in the pool as it is now, in the buckets it came from. */
export function refundDraws(pool: ScrapPool, draws: readonly PoolDraw[]): ScrapPool {
  return draws.reduce((next, { tl, count }) => addToScrapPool(next, tl, count), pool)
}

// ---------------------------------------------------------------------------
// Upkeep (p.218)
// ---------------------------------------------------------------------------

export type UpkeepPayment = {
  /** The pool after the draw. */
  pool: ScrapPool
  /** Which buckets paid (lowest qualifying first). */
  draws: PoolDraw[]
  /** The Upkeep due this Downtime, after the type's reduction (Engineering −2). */
  cost: number
  /** Scrap actually drawn from the pool toward the Upkeep. */
  drawn: number
  /** Free Scrap the crawler type adds each Downtime (Engineering +2, p.216). */
  freeCredit: number
  /** Scrap credited to the Upgrade Pool: the Upkeep, when paid in full, plus the free Scrap. */
  upgradeCredit: number
  /** What the pool could not cover (0 = paid in full); advisory. */
  short: number
}

/**
 * The Upkeep a crawler owes each Downtime, with its working where its type
 * takes some off (Engineering, p.216): `{ owed: 3, base: 5, less: 2 }`. The
 * sheet's tile and Pay Upkeep both read `owed`, so they agree (r4 A8).
 */
export function upkeepOwed(
  crawlerTl: number,
  typeRef?: string
): { owed: number; base: number; less: number } {
  const base = crawlerUpkeepCost(crawlerTl)
  const owed = crawlerUpkeepCost(crawlerTl, typeRef)
  return { owed, base, less: base - owed }
}

/** How much scrap the pool is short of this Downtime's Upkeep (0 = covered). */
export function upkeepShortfall(pool: ScrapPool, crawlerTl: number, typeRef?: string): number {
  return poolShortfall(pool, crawlerTl, crawlerUpkeepCost(crawlerTl, typeRef))
}

/**
 * Pay Upkeep: draw the tier's Upkeep (crawler TL or higher, less the type's
 * reduction) from the pool and credit it to the Upgrade Pool (p.218), plus the
 * type's free Scrap for the Downtime (p.216). A short pool spends what it has
 * and names the rest in `short` (advisory: the payment still lands), but
 * credits nothing: the Deterioration roll it still owes brings the free Scrap.
 */
export function payUpkeep(pool: ScrapPool, crawlerTl: number, typeRef?: string): UpkeepPayment {
  const cost = crawlerUpkeepCost(crawlerTl, typeRef)
  const short = poolShortfall(pool, crawlerTl, cost)
  const paid = drawFromPool(pool, crawlerTl, cost, { partial: true })
  const drawn = cost - short
  const freeCredit = short > 0 ? 0 : crawlerTypeDowntimeUpgradeBonus(typeRef)
  return {
    pool: paid.pool,
    draws: paid.draws,
    cost,
    drawn,
    freeCredit,
    upgradeCredit: short > 0 ? 0 : drawn + freeCredit,
    short
  }
}

/**
 * Paid Upkeep as the one crawler patch both the Live Sheet and Play write:
 * the drawn pool and the credited Upgrade Pool.
 */
export function payUpkeepPatch(
  crawler: Pick<Crawler, 'scrapPool' | 'upgradePool' | 'type'>,
  crawlerTl: number
): { patch: { scrapPool: ScrapPool; upgradePool: number }; payment: UpkeepPayment } {
  const payment = payUpkeep(crawler.scrapPool ?? {}, crawlerTl, crawler.type)
  const upgradePool = (crawler.upgradePool ?? 0) + payment.upgradeCredit
  return { patch: { scrapPool: payment.pool, upgradePool }, payment }
}

/**
 * Voluntary Upgrade-Pool contribution (p.218 "spend additional Scrap towards
 * your Upgrade Pool"): draws `amount` Scrap (crawler TL or higher) from the
 * pool; the caller adds `amount` to `upgradePool`. Null when unaffordable.
 */
export function contributeToUpgradePool(
  pool: ScrapPool,
  crawlerTl: number,
  amount: number
): { pool: ScrapPool; draws: PoolDraw[] } | null {
  if (amount <= 0) return null
  return drawFromPool(pool, crawlerTl, amount)
}

// ---------------------------------------------------------------------------
// Crawler Deterioration Table (p.219)
// ---------------------------------------------------------------------------

export type DeteriorationOutcome =
  | 'safe' // 20 — chugs along
  | 'lose-sp' // 11-19 — lose 5 SP
  | 'choose-bay' // 6-10 — player chooses a Bay to damage
  | 'random-bay' // 2-5 — a random Bay is damaged
  | 'sp-and-random-bay' // 1 — lose 5 SP AND a random Bay is damaged

/** SP lost on the 11-19 and 1 bands. */
export const DETERIORATION_SP_LOSS = 5

/** Maps a Deterioration Table d20 roll to its outcome band (p.219). */
export function deteriorationOutcome(roll: number): DeteriorationOutcome {
  if (roll <= 1) return 'sp-and-random-bay'
  if (roll <= 5) return 'random-bay'
  if (roll <= 10) return 'choose-bay'
  if (roll <= 19) return 'lose-sp'
  return 'safe'
}

export type DeteriorationEffect = {
  /** The d20 rolled on the table. */
  roll: number
  outcome: DeteriorationOutcome
  /** SP lost (0 or DETERIORATION_SP_LOSS). */
  spLoss: number
  /** SP after the loss, floored at 0. */
  nextSP: number
  /**
   * Index into `crawlerBays` of the randomly-picked Bay to damage (the 2-5
   * and 1 bands — "chosen at random" is mechanical, so it auto-applies).
   * Null when the band picks no Bay or the crawler has no Bays.
   */
  randomBayIndex: number | null
  /** True on 6-10: the PLAYER chooses which Bay to mark Damaged (ADR-007). */
  requiresPlayerChoice: boolean
}

type DeteriorationInput = {
  /** Current SP at the moment of the failed Upkeep. */
  currentSP: number
  /** How many Bays the crawler has (the random pick rolls 1..bayCount). */
  bayCount: number
  /** Injectable roller — used for the d20 AND the random Bay pick. */
  roll: Roll
}

/**
 * Rolls the Crawler Deterioration Table (failed Upkeep, p.219) and computes
 * the deterministic effect. The random-Bay bands pick uniformly across ALL
 * Bays (rules: "a Bay chosen at random" — an already-Damaged pick simply
 * stays Damaged).
 */
export function performDeterioration({
  currentSP,
  bayCount,
  roll
}: DeteriorationInput): DeteriorationEffect {
  const tableRoll = roll(20)
  const outcome = deteriorationOutcome(tableRoll)

  const losesSp = outcome === 'lose-sp' || outcome === 'sp-and-random-bay'
  const picksBay = outcome === 'random-bay' || outcome === 'sp-and-random-bay'
  const spLoss = losesSp ? DETERIORATION_SP_LOSS : 0

  return {
    roll: tableRoll,
    outcome,
    spLoss,
    nextSP: Math.max(0, currentSP - spLoss),
    randomBayIndex: picksBay && bayCount > 0 ? roll(bayCount) - 1 : null,
    requiresPlayerChoice: outcome === 'choose-bay'
  }
}

/** Unpaid Upkeep on one crawler: what the roll came to, and the patch that applies it. */
export type DeteriorationResult = {
  effect: DeteriorationEffect
  /** The bay the random pick damages, by slug; null when the row picks none. */
  bayRef: string | null
  patch: Partial<Pick<Crawler, 'currentSP' | 'crawlerBays' | 'upgradePool'>>
}

/**
 * Roll the Crawler Deterioration Table for `crawler`: the SP loss and the
 * "chosen at random" Bay as one patch, so neither half lands alone. The 6-10
 * row's Bay is the player's to pick, so it patches nothing (ADR-007).
 * The type's free Scrap for the Downtime (Engineering, p.216) comes with it:
 * a short payment leaves it to this roll, so it is credited once.
 */
export function deteriorate(crawler: Crawler, roll: Roll): DeteriorationResult {
  const bays = crawler.crawlerBays ?? []
  // Lost from the stored SP, not the clamped display (`resolvePoolStart`).
  const currentSP = resolvePoolStart(crawler.currentSP, crawlerMaxSP(crawler))
  const effect = performDeterioration({ currentSP, bayCount: bays.length, roll })
  const free = crawlerTypeDowntimeUpgradeBonus(crawler.type)
  const entry = effect.randomBayIndex === null ? undefined : bays[effect.randomBayIndex]
  return {
    effect,
    bayRef: entry?.bayRef ?? null,
    patch: {
      ...(effect.spLoss > 0 ? { currentSP: effect.nextSP } : {}),
      ...(entry ? { crawlerBays: withBayDamaged(bays, effect.randomBayIndex ?? -1) } : {}),
      ...(free > 0 ? { upgradePool: (crawler.upgradePool ?? 0) + free } : {})
    }
  }
}

/** The bays with the one at `index` Damaged. */
export function withBayDamaged<T extends { condition?: 'intact' | 'damaged' | undefined }>(
  bays: readonly T[],
  index: number
): T[] {
  return bays.map((bay, i) => (i === index ? { ...bay, condition: 'damaged' as const } : bay))
}

// ---------------------------------------------------------------------------
// Restoring the crawler (p.220)
// ---------------------------------------------------------------------------

/**
 * Restore `amount` SP for 1 Scrap of the crawler's Tech Level or higher each
 * (p.220), or null when the pool or the SP missing does not cover it.
 */
export function restoreSpPatch(
  crawler: Crawler,
  amount: number
): { patch: Pick<Crawler, 'scrapPool' | 'currentSP'>; draws: PoolDraw[] } | null {
  const max = crawlerMaxSP(crawler)
  const now = resolvePoolStart(crawler.currentSP, max)
  if (amount <= 0 || now + amount > max) return null
  const paid = drawFromPool(crawler.scrapPool ?? {}, crawler.techLevel, amount)
  return paid === null
    ? null
    : { patch: { scrapPool: paid.pool, currentSP: now + amount }, draws: paid.draws }
}

// ---------------------------------------------------------------------------
// Upgrading the crawler (p.218-219)
// ---------------------------------------------------------------------------

export type CrawlerUpgradeQuote = {
  fromTl: number
  toTl: number
  /** Upgrade Value in TL Scrap (30 per crawler-tech-levels.json). */
  cost: number
  /** upgradePool >= cost. */
  affordable: boolean
  /** Upgrade Pool left after paying the cost (unclamped math, min 0 shown). */
  remainingPool: number
}

/**
 * Quote the next sequential Tech-Level upgrade against the Upgrade Pool.
 * Returns `null` at Tech 6 (no further upgrade) or when the upgrade cost is
 * not determinable from the reference data.
 */
export function crawlerUpgradeQuote(
  crawlerTl: number,
  upgradePool: number
): CrawlerUpgradeQuote | null {
  // The data's null upgradeCost marks the top tier; no record, no cost.
  const cost = nextTierUpgradeCost(crawlerTl)
  if (cost === null) return null
  return {
    fromTl: crawlerTl,
    toTl: crawlerTl + 1,
    cost,
    affordable: upgradePool >= cost,
    remainingPool: Math.max(0, upgradePool - cost)
  }
}

/**
 * The upgrade as one patch: the next Tech Level, its cost off the Upgrade
 * Pool, and every damaged Bay repaired (p.219). Null while the pool is short.
 */
export function upgradePatch(
  crawler: Pick<Crawler, 'techLevel' | 'upgradePool' | 'crawlerBays'>
): Partial<Pick<Crawler, 'techLevel' | 'upgradePool' | 'crawlerBays'>> | null {
  const quote = crawlerUpgradeQuote(crawler.techLevel, crawler.upgradePool ?? 0)
  if (!quote?.affordable) return null
  const bays = crawler.crawlerBays ?? []
  return {
    techLevel: quote.toTl,
    upgradePool: quote.remainingPool,
    ...(bays.some(bay => (bay.condition ?? 'intact') === 'damaged')
      ? { crawlerBays: bays.map(bay => ({ ...bay, condition: 'intact' as const })) }
      : {})
  }
}

// ---------------------------------------------------------------------------
// Trading Scrap — fixed-rate TL exchange (p.223)
// ---------------------------------------------------------------------------

function gcd(a: number, b: number): number {
  return b === 0 ? a : gcd(b, a % b)
}

/**
 * The smallest number of `fromTl` pieces that converts EXACTLY into whole
 * `toTl` pieces (the fixed rates cannot be bartered or split): toTl/gcd.
 * E.g. T2→T3 steps by 3 (3× T2 → 2× T3); T1→T4 steps by 4.
 */
export function exchangeStep(fromTl: number, toTl: number): number {
  return toTl / gcd(fromTl, toTl)
}

/**
 * How many `toTl` pieces `fromCount`× `fromTl` Scrap converts into at the
 * fixed equal-value rate — or `null` when the exchange isn't exact (the
 * Trading Bay never makes change) or the inputs are degenerate.
 */
export function convertedCount(fromTl: number, fromCount: number, toTl: number): number | null {
  if (fromCount <= 0 || fromTl === toTl) return null
  if (!isNumericTechLevel(fromTl) || !isNumericTechLevel(toTl)) return null
  const value = fromTl * fromCount // each piece of Scrap is worth its Tech Level (p.223)
  return value % toTl === 0 ? value / toTl : null
}

/**
 * Apply a fixed-rate Scrap exchange to the pool: `fromCount`× `fromTl` out,
 * the equal-value `toTl` count in. Null when the exchange isn't exact or the
 * `fromTl` bucket is short.
 */
export function convertScrap(
  pool: ScrapPool,
  fromTl: number,
  fromCount: number,
  toTl: number
): { pool: ScrapPool; toCount: number } | null {
  const toCount = convertedCount(fromTl, fromCount, toTl)
  if (toCount === null) return null
  if (scrapPoolBucket(pool, fromTl) < fromCount) return null
  const next = addToScrapPool(addToScrapPool(pool, fromTl, -fromCount), toTl, toCount)
  return { pool: next, toCount }
}

// ---------------------------------------------------------------------------
// Bay gate (Trading Bay damaged = no trading, p.223)
// ---------------------------------------------------------------------------

export type BayGate = {
  /** The named bay is installed on the crawler. */
  present: boolean
  /** The installed bay is currently Damaged. */
  damaged: boolean
  /** present && !damaged. */
  operational: boolean
}

/**
 * Presence + condition gate for one bay, by slug (e.g. 'trading-bay'): a
 * Damaged Trading Bay blocks Scrap trading and the availability roll entirely.
 */
export function bayGate(crawler: Pick<Crawler, 'crawlerBays'>, slug: string): BayGate {
  const entry = (crawler.crawlerBays ?? []).find(bay => bay.bayRef === slug)
  const present = entry !== undefined
  const damaged = present && (entry.condition ?? 'intact') === 'damaged'
  return { present, damaged, operational: present && !damaged }
}
