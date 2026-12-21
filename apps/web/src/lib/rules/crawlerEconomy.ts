/**
 * Union Crawler economy actions.
 *
 * Salvage Union Core Book p.218-223 — the Downtime economy loop around the
 * crawler's shared scrap pool:
 *
 * - Upkeep (p.218): the tier's `upkeepCost` in Scrap of the crawler's Tech
 *   Level per Downtime. Paid Upkeep credits the Upgrade Pool in full. Failing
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
 * - Trading Bay Table (p.223): d20 — 20 a Chassis; 11-19 a System AND a
 *   Module; 6-10 a System; 2-5 a Module; 1 nothing. Wares are always one Tech
 *   Level above the crawler's.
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
  crawlerTypeDowntimeUpgradeBonus,
  crawlerUpkeepCost,
  isNumericTechLevel,
  NUMERIC_TECH_LEVELS,
  nextTierUpgradeCost
} from 'salvageunion-reference/rules'
import { libRulesCopy } from '../../messages/lib-rules'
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
  /** Scrap credited to the Upgrade Pool: what was drawn plus the free Scrap. */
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
 * reduction) from the pool and credit what was drawn to the Upgrade Pool
 * (p.218), plus the type's free Scrap for the Downtime (p.216). A short pool
 * spends what it has, credits only that, and names the rest in `short`
 * (advisory: the payment still lands); the caller still offers Deterioration.
 */
export function payUpkeep(pool: ScrapPool, crawlerTl: number, typeRef?: string): UpkeepPayment {
  const cost = crawlerUpkeepCost(crawlerTl, typeRef)
  const short = poolShortfall(pool, crawlerTl, cost)
  const paid = drawFromPool(pool, crawlerTl, cost, { partial: true })
  const drawn = cost - short
  const freeCredit = crawlerTypeDowntimeUpgradeBonus(typeRef)
  return {
    pool: paid.pool,
    draws: paid.draws,
    cost,
    drawn,
    freeCredit,
    upgradeCredit: drawn + freeCredit,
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
// Trading Bay Table — Downtime availability roll (p.223)
// ---------------------------------------------------------------------------

export type TradingAvailability =
  | 'chassis' // 20
  | 'system-and-module' // 11-19
  | 'system' // 6-10
  | 'module' // 2-5
  | 'nothing' // 1

/** Display text per band — mirrors the SRD Trading Bay Table (p.223). */
export const TRADING_AVAILABILITY_LABEL: Record<TradingAvailability, string> = {
  chassis: libRulesCopy('tradeChassis'),
  'system-and-module': libRulesCopy('tradeSystemAndModule'),
  system: libRulesCopy('tradeSystem'),
  module: libRulesCopy('tradeModule'),
  nothing: libRulesCopy('tradeNothing')
}

/** Maps a Trading Bay Table d20 roll to its availability band (p.223). */
export function tradingAvailability(roll: number): TradingAvailability {
  if (roll <= 1) return 'nothing'
  if (roll <= 5) return 'module'
  if (roll <= 10) return 'system'
  if (roll <= 19) return 'system-and-module'
  return 'chassis'
}

/**
 * Wares for trade are always ONE Tech Level above the crawler's (p.223),
 * capped at Tech 6 (the highest tech level that exists).
 */
export function tradingSourceTl(crawlerTl: number): number {
  return Math.min(crawlerTl + 1, 6)
}

export type TradingRollResult = {
  roll: number
  availability: TradingAvailability
  /** The Tech Level of whatever is available (crawler TL + 1, capped). */
  sourceTl: number
}

/** Roll the Trading Bay Table for this Downtime (once per Downtime, p.223). */
export function performTradingRoll({
  crawlerTl,
  roll
}: {
  crawlerTl: number
  roll: Roll
}): TradingRollResult {
  const tableRoll = roll(20)
  return {
    roll: tableRoll,
    availability: tradingAvailability(tableRoll),
    sourceTl: tradingSourceTl(crawlerTl)
  }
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
