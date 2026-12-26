/**
 * Expansion salvage: Bio-Salvage, Chimerium and Meld Nanites.
 *
 * None of these is Scrap of a Tech Level, so each has its own bucket beside
 * the six Tech buckets of the crawler's pool (`ScrapPoolSchema`):
 *
 * - **Bio-Salvage** (B): 1 Cargo Slot, trades for 1 Tech 1 Scrap, cannot
 *   craft or repair ordinary tech (Core Book p.275); crafts Bio-Tech at its
 *   Bio-Salvage Value in a Bio-Crafting Bay (We Were Here First! p.61).
 * - **Chimerium**: 1 Cargo Slot, trades as Tech 6 Scrap, and counts as 10
 *   Bio-Salvage to craft Bio-Tech (WWHF pp.9-10).
 * - **Inert Meld Nanites** (N): a pile trades for 1 Tech 1 Scrap and cannot
 *   craft or repair. Processing them is a Downtime action in a Nanite
 *   Processing Bay: a d20 per pile, and a 20 is an Active Meld Nanite (False
 *   Flag p.66).
 * - **Active Meld Nanites**: trade as Tech 6 Scrap and craft Nanite-Tech at
 *   its Salvage Value, in a Nanite Processing Bay or a Tech 6 Crafting Bay
 *   (False Flag p.66).
 *
 * PURE: no React, no store.
 */

import type { ScrapPool } from 'game-domain/schemas/crawler'

export type ExoticKey = 'bio' | 'chimerium' | 'inertNanites' | 'activeNanites'

export type ExoticResource = {
  key: ExoticKey
  /** The Tech Level of the one Scrap each piece trades for. */
  tradeTl: 1 | 6
}

/** The four, in the order the sheet shows them. */
export const EXOTIC_RESOURCES: readonly ExoticResource[] = [
  { key: 'bio', tradeTl: 1 },
  { key: 'chimerium', tradeTl: 6 },
  { key: 'inertNanites', tradeTl: 1 },
  { key: 'activeNanites', tradeTl: 6 }
]

/** Read one resource. Absent reads as 0 (schema contract). */
export function exoticBucket(pool: ScrapPool, key: ExoticKey): number {
  return pool[key] ?? 0
}

/** A new pool with `delta` applied to one resource, floored at 0. */
export function addToExotic(pool: ScrapPool, key: ExoticKey, delta: number): ScrapPool {
  return { ...pool, [key]: Math.max(0, exoticBucket(pool, key) + delta) }
}

/** True when the pool holds any of the four. */
export function hasExotic(pool: ScrapPool): boolean {
  return EXOTIC_RESOURCES.some(r => exoticBucket(pool, r.key) > 0)
}

/** The resource's definition. */
function exoticResource(key: ExoticKey): ExoticResource {
  return EXOTIC_RESOURCES.find(r => r.key === key) ?? (EXOTIC_RESOURCES[0] as ExoticResource)
}

/**
 * Trade `count` pieces of a resource for Scrap: each piece is one Scrap of
 * its trade Tech Level. Null when the bucket is short or `count` is not a
 * positive whole number.
 */
export function tradeExotic(
  pool: ScrapPool,
  key: ExoticKey,
  count: number
): { pool: ScrapPool; tl: 1 | 6; scrap: number } | null {
  if (!Number.isInteger(count) || count <= 0) return null
  if (exoticBucket(pool, key) < count) return null
  const { tradeTl } = exoticResource(key)
  const tlKey = `tl${tradeTl}` as const
  const next = addToExotic(pool, key, -count)
  return { pool: { ...next, [tlKey]: (next[tlKey] ?? 0) + count }, tl: tradeTl, scrap: count }
}
