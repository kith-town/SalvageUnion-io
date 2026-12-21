/**
 * unitStats.model — each unit's numbers with their derived maxima, as the
 * Units column, the phone's pinned row and the crew read them (play.md §4).
 * No React and no store, so every place that shows a vital reads the same
 * maximum the server serves the crew (`game-domain/rules/crewStatus`).
 */

import { mechMaxima, pilotMaxima } from 'game-domain/rules/crewStatus'
import { totalLotUnits } from 'game-domain/schemas/cargoLot'
import type { Crawler } from 'game-domain/schemas/crawler'
import type { Mech } from 'game-domain/schemas/mech'
import type { Pilot } from 'game-domain/schemas/pilot'
import type { RefCrawlerBay } from 'salvageunion-reference'
import {
  crawlerMaxSPParts,
  mechMaxCargo,
  resolveGauge,
  resolvePool
} from 'salvageunion-reference/rules'
import { resolveCrawlerBay } from '../lib/crawlerRefs'
import { playCopy } from '../messages/play'

/** One vital: its current value and its derived maximum. */
export type UnitGauge = { label: string; value: number; max: number }

/**
 * HP and AP with their derived maxima. `crawler`'s tier drives Stat Training.
 * The maxima are `pilotMaxima`, the derivation the server serves the crew.
 */
export function pilotVitals(
  pilot: Pilot,
  crawler: Pick<Crawler, 'techLevel'> | null
): { gauges: UnitGauge[] } {
  const { maxHP, maxAP } = pilotMaxima(pilot, crawler)
  return {
    gauges: [
      { label: 'HP', value: resolvePool(pilot.currentHP, maxHP), max: maxHP },
      { label: 'AP', value: resolvePool(pilot.currentAP, maxAP), max: maxAP }
    ]
  }
}

/** Each injury, as the Units box and the Crew read it ("Major injury: broken arm"). */
export function injuryLines(pilot: Pilot): string[] {
  return (pilot.injuries ?? []).map(injury => {
    const kind = playCopy(injury.severity === 'major' ? 'majorInjury' : 'minorInjury')
    return injury.note ? `${kind}: ${injury.note}` : kind
  })
}

/**
 * The mech's pools and their maxima. Beefcake is a PILOT ability that raises
 * the piloted MECH's Max SP and Cargo (ADR-029), so the pilot's abilities and
 * the seat's switched-on effects come in too. SP, EP and Heat are
 * `mechMaxima`, the derivation the server serves the crew.
 */
export function mechStats(
  mech: Mech,
  pilotAbilities: string[] | undefined,
  switchedOn: readonly string[]
) {
  const { chassis, active, piloting, spParts, maxSP, maxEP, maxHeat } = mechMaxima(
    mech,
    pilotAbilities,
    switchedOn
  )
  const maxCargo = mechMaxCargo(mech, chassis, piloting)
  return {
    chassis,
    active,
    piloting,
    spParts,
    maxSP,
    maxEP,
    maxHeat,
    maxCargo,
    sp: resolvePool(mech.currentSP, maxSP),
    ep: resolvePool(mech.currentEP, maxEP),
    heat: resolveGauge(mech.currentHeat, maxHeat),
    cargo: totalLotUnits(mech.cargoLots)
  }
}

/** The crawler's SP with its derived maximum. */
export function hullGauge(crawler: Crawler): UnitGauge {
  const maxSP = crawlerMaxSPParts(crawler).total
  return { label: 'SP', value: resolvePool(crawler.currentSP, maxSP), max: maxSP }
}

/**
 * Each installed bay by name, its reference entity when it resolves (its
 * Mini in the crawler's box), and whether it is damaged.
 */
export function bayConditions(
  crawler: Crawler
): { name: string; entity: RefCrawlerBay | null; damaged: boolean }[] {
  return (crawler.crawlerBays ?? []).map(bay => {
    const entity = resolveCrawlerBay(bay.bayRef)
    return {
      name: entity?.name ?? bay.bayRef,
      entity,
      damaged: (bay.condition ?? 'intact') === 'damaged'
    }
  })
}

/** An amount as typed ("3"): a whole number above zero, or null. */
export function amountOf(text: string): number | null {
  const trimmed = text.trim()
  if (!/^\d{1,3}$/.test(trimmed)) return null
  const n = Number(trimmed)
  return n > 0 ? n : null
}

/**
 * An amount typed with its sign (r6 A15): "-12" is damage, "+3" a repair, and
 * "12" leaves the direction to the − / + buttons (`sign` null). The minus may
 * be typed as a hyphen or the true minus sign.
 */
export function signedAmountOf(text: string): { amount: number; sign: 1 | -1 | null } | null {
  const match = /^([+\-\u2212])?\s*(\d{1,3})$/.exec(text.trim())
  if (match === null) return null
  const amount = amountOf(match[2] ?? '')
  if (amount === null) return null
  return { amount, sign: match[1] === undefined ? null : match[1] === '+' ? 1 : -1 }
}

/** A vital after a change of `delta` (damage is negative), kept within 0…max. */
export function vitalAfter(value: number, delta: number, max: number): number {
  return Math.min(Math.max(value + delta, 0), max)
}
