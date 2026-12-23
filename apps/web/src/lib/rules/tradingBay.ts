/**
 * What a crawler's Trading Bay sells, and what its type changes (Core Book).
 *
 * - Trading Bay Table (p.223): d20 — 20 a Chassis; 11-19 a System AND a
 *   Module; 6-10 a System; 2-5 a Module; 1 nothing. Wares are always one Tech
 *   Level above the crawler's.
 * - A Trade Caravan rolls on its Improved Trading Bay instead (p.217), and its
 *   Savvy Trader takes 1 Scrap off each ware.
 * - An Engineering crawler's Research Engineer crafts one item a Tech Level
 *   higher each Downtime (p.216).
 *
 * Pure: the d20 is injected (`Roll`).
 */

import type { Roll } from 'salvageunion-reference/rules'
import { TECH_LEVEL_MAX } from 'salvageunion-reference/rules'
import { libRulesCopy } from '../../messages/lib-rules'
import { resolveCrawlerType } from '../crawlerRefs'

export type TradingAvailability =
  | 'chassis-system-and-module' // Improved 20
  | 'chassis-and-system' // Improved 11-19
  | 'chassis-and-module' // Improved 6-10
  | 'chassis' // 20
  | 'system-and-module' // 11-19, Improved 2-5
  | 'system' // 6-10
  | 'module' // 2-5
  | 'nothing' // 1

/** Display text per band — mirrors the SRD's two Trading Bay tables (p.217, p.223). */
export const TRADING_AVAILABILITY_LABEL: Record<TradingAvailability, string> = {
  'chassis-system-and-module': libRulesCopy('tradeChassisSystemAndModule'),
  'chassis-and-system': libRulesCopy('tradeChassisAndSystem'),
  'chassis-and-module': libRulesCopy('tradeChassisAndModule'),
  chassis: libRulesCopy('tradeChassis'),
  'system-and-module': libRulesCopy('tradeSystemAndModule'),
  system: libRulesCopy('tradeSystem'),
  module: libRulesCopy('tradeModule'),
  nothing: libRulesCopy('tradeNothing')
}

/** The two Trading Bay tables, by their reference names. */
export const TRADING_BAY_TABLE = 'Trading Bay'
const IMPROVED_TRADING_BAY_TABLE = 'Improved Trading Bay'

/**
 * The table a crawler of this type rolls its wares on: the type's own where it
 * has one (Trade Caravan, p.217), else the Trading Bay's (p.223).
 */
export function tradingTable(typeRef: string | undefined): string {
  const abilities = typeRef ? (resolveCrawlerType(typeRef)?.actions ?? []) : []
  return abilities.includes(IMPROVED_TRADING_BAY_TABLE)
    ? IMPROVED_TRADING_BAY_TABLE
    : TRADING_BAY_TABLE
}

/**
 * What a ware of `salvageValue` costs at this type's Trading Bay: its Salvage
 * Value (p.223), less the Savvy Trader's 1 Scrap to a minimum of one where the
 * type has the Improved Trading Bay (p.217).
 */
export function tradePrice(salvageValue: number, typeRef: string | undefined): number {
  return tradingTable(typeRef) === IMPROVED_TRADING_BAY_TABLE
    ? Math.max(1, salvageValue - 1)
    : salvageValue
}

/**
 * The Tech Level the type's Research Engineer crafts at, once per Downtime:
 * one above the crawler's (Engineering, p.216). Null for every other type and
 * at the top level.
 */
export function researchCraftTl(crawlerTl: number, typeRef: string | undefined): number | null {
  const lead = typeRef ? resolveCrawlerType(typeRef)?.npc?.position : undefined
  return lead === 'Research Engineer' && crawlerTl < TECH_LEVEL_MAX ? crawlerTl + 1 : null
}

/** Maps a d20 roll on a crawler type's trading table to its availability band (p.217, p.223). */
export function tradingAvailability(roll: number, typeRef?: string): TradingAvailability {
  if (roll <= 1) return 'nothing'
  if (tradingTable(typeRef) === IMPROVED_TRADING_BAY_TABLE) {
    if (roll <= 5) return 'system-and-module'
    if (roll <= 10) return 'chassis-and-module'
    if (roll <= 19) return 'chassis-and-system'
    return 'chassis-system-and-module'
  }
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
  /** The roll that counts: the second, where a 1 was re-rolled. */
  roll: number
  /** The Improved Trading Bay's first 1, rolled again (p.217). */
  rerolled?: true
  availability: TradingAvailability
  /** The Tech Level of whatever is available (crawler TL + 1, capped). */
  sourceTl: number
}

/**
 * Roll the crawler type's trading table for this Downtime (once per Downtime,
 * p.223). The Improved Trading Bay rolls a first 1 again; a second is nothing
 * (p.217).
 */
export async function performTradingRoll({
  crawlerTl,
  typeRef,
  rollOn
}: {
  crawlerTl: number
  typeRef?: string | undefined
  /** The dice for the named table: asked for again for a re-roll, so each is a roll of its own. */
  rollOn: (tableName: string) => Promise<Roll>
}): Promise<TradingRollResult> {
  const table = tradingTable(typeRef)
  const first = (await rollOn(table))(20)
  const again = first === 1 && table === IMPROVED_TRADING_BAY_TABLE
  const tableRoll = again ? (await rollOn(table))(20) : first
  return {
    roll: tableRoll,
    ...(again ? { rerolled: true as const } : {}),
    availability: tradingAvailability(tableRoll, typeRef),
    sourceTl: tradingSourceTl(crawlerTl)
  }
}
