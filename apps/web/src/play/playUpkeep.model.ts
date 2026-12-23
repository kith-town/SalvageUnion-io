/**
 * Paying a Downtime's Upkeep from Play (play.md §6, §10): the player's step
 * box (`PlayDowntimeStep`) and the Mediator's Upkeep row both pay it here.
 * The draw from the crawler's pool and the credit to its Upgrade Pool
 * (`payUpkeepPatch`, the Live Sheet's patch too) go as this Downtime's one
 * Upkeep op (`claim`), so the payment and its once-per-Downtime mark land
 * together, and a second press changes nothing.
 *
 * Upkeep is paid in full or not at all (Core Book p.218), so a pool too small
 * pays nothing and marks nothing Paid (r4 A7): the rows read "Short by N"
 * (`upkeepShort`), Pay stands off saying what it will take, one line cites
 * where the book covers unpaid Upkeep, and Roll Deterioration
 * (`rollDeterioration`) settles it: the table's roll, its SP loss and random
 * Bay as this Downtime's one Deterioration op, never beside a payment. A 6-10
 * leaves the Bay to the players (ADR-007): the room keeps it owed
 * (`deterioration-bay`) until one is picked (`owed-bay`).
 */

import type { Crawler } from 'game-domain/schemas/crawler'
import { crawlerMaxSP, crawlerUpkeepCost, resolvePoolStart } from 'salvageunion-reference/rules'
import { create } from 'zustand'
import { describeDeterioration } from '../build/sheet/crawlerEconomyDialogState.model'
import { resolveCrawlerBay } from '../lib/crawlerRefs'
import { keptRoll, letDiceGo, sheetDeterioration } from '../lib/keptDice'
import {
  crawlerUpgradeQuote,
  deteriorate,
  payUpkeepPatch,
  poolAvailableAtOrAbove,
  upkeepShortfall
} from '../lib/rules/crawlerEconomy'
import { BAY_REPAIR_COST } from '../lib/rules/crawlerItems'
import { scrapTurn, writeInTurn } from '../lib/writeInTurn'
import { playCopy } from '../messages/play'
import { playDowntimeCopy } from '../messages/play-downtime'
import type { PlayStore } from './play.model'
import type { DowntimeView, PlayDowntime } from './situation.model'
import type { PlayActions } from './usePlayActions'

/** How much Scrap the crawler's pool is short of this Downtime's Upkeep; 0 when it covers it. */
export function upkeepShort(crawler: Pick<Crawler, 'scrapPool' | 'techLevel' | 'type'>): number {
  return upkeepShortfall(crawler.scrapPool ?? {}, crawler.techLevel, crawler.type)
}

/**
 * What a payment came to: the words for it (none where the refusal has said its
 * own), and whether it is settled, so the step may be taken and left behind.
 */
export type Settling = { said: string | null; settled: boolean }

/** Pay it off the crawler as it is now; settled with no crawler to pay for. */
export async function payDowntimeUpkeep({
  crawler,
  store,
  claim
}: {
  crawler: Crawler | null
  store: Pick<PlayStore, 'get'>
  claim: PlayDowntime['claim']
}): Promise<Settling> {
  if (crawler === null) return { said: null, settled: true }
  return writeInTurn(scrapTurn(crawler.id), () => payNow({ crawler, store, claim }))
}

async function payNow({
  crawler,
  store,
  claim
}: {
  crawler: Crawler
  store: Pick<PlayStore, 'get'>
  claim: PlayDowntime['claim']
}): Promise<Settling> {
  // At the Tech Level it has now: an upgrade pressed just before raises the price.
  const fresh = store.get('crawler', crawler.id) ?? crawler
  const tl = fresh.techLevel
  const paid = payUpkeepPatch(fresh, tl)
  // Short: nothing is drawn and nothing is claimed, so it is never marked Paid.
  const { short } = paid.payment
  if (short > 0) {
    const scrap = crawlerUpkeepCost(tl, fresh.type)
    const said = `${playCopy('upkeepShort', { scrap, tl, short })} ${playCopy('unpaidUpkeepCite')}`
    return { said, settled: false }
  }
  const answer = await claim('upkeep', crawler.id, paid.patch)
  if (answer === 'already') return { said: playCopy('upkeepAlreadyPaid'), settled: true }
  if (answer !== 'made') return { said: null, settled: false }
  letDiceGo(sheetDeterioration(crawler.id))
  return { said: playCopy('paidTheUpkeep', { pool: paid.patch.upgradePool }), settled: true }
}

/** The places of the crawler's Damaged Bays. */
export function damagedBays(crawler: Pick<Crawler, 'crawlerBays'>): number[] {
  return (crawler.crawlerBays ?? []).flatMap((bay, i) => (bay.condition === 'damaged' ? [i] : []))
}

/**
 * What this tab's Deterioration roll came to, in words, by the Downtime it was
 * made in.
 */
export const useDeterioration = create<{
  said: Readonly<Record<string, string>>
  put: (runId: string, said: string) => void
}>(set => ({
  said: {},
  put: (runId, said) => set(was => ({ said: { ...was.said, [runId]: said } }))
}))

/**
 * Whether the Upkeep step still has something for the crawler (r7 D3 holds the
 * step for it): Upkeep to settle, a Deterioration roll to read (and its Bay to
 * pick), an upgrade the pool affords, or Scrap left for the Upgrade Pool or a repair.
 */
export function upkeepOpen(
  crawler: Crawler,
  { upkeepSpent, deteriorated = false }: Pick<DowntimeView, 'upkeepSpent' | 'deteriorated'>
): boolean {
  if (!upkeepSpent || deteriorated) return true
  const quote = crawlerUpgradeQuote(crawler.techLevel, crawler.upgradePool ?? 0)
  if (quote?.affordable) return true
  const scrap = poolAvailableAtOrAbove(crawler.scrapPool ?? {}, crawler.techLevel)
  if (scrap === 0) return false
  const max = crawlerMaxSP(crawler)
  return (
    quote !== null ||
    resolvePoolStart(crawler.currentSP, max) < max ||
    (scrap >= BAY_REPAIR_COST &&
      (crawler.crawlerBays ?? []).some(bay => bay.condition === 'damaged'))
  )
}

/** A bay's name, or its slug where the reference has none. */
export function bayName(bayRef: string): string {
  return resolveCrawlerBay(bayRef)?.name ?? bayRef
}

/**
 * Roll for unpaid Upkeep and apply it, once per Downtime: what it came to, in
 * words, or null where nothing was applied (settled already, a pool that pays
 * by now, or a write that failed and said so).
 */
export async function rollDeterioration({
  crawler,
  store,
  claim,
  rollFor,
  runId
}: {
  crawler: Crawler
  store: Pick<PlayStore, 'get'>
  claim: PlayDowntime['claim']
  rollFor: PlayActions['rollFor']
  runId: string
}): Promise<string | null> {
  const roll = await keptRoll(runId, () =>
    rollFor('Crawler Deterioration', playDowntimeCopy('deteriorationTitle'))
  )
  return writeInTurn(scrapTurn(crawler.id), async () => {
    const fresh = store.get('crawler', crawler.id) ?? crawler
    // Scrap gained while the dice loaded: a pool that pays owes no roll.
    if (upkeepShort(fresh) === 0) return null
    const { effect, bayRef, patch } = deteriorate(fresh, roll)
    // A Bay to pick is only owed where one is still Intact.
    const bayOwed =
      effect.requiresPlayerChoice && (fresh.crawlerBays ?? []).some(b => b.condition !== 'damaged')
    const answer = await (bayOwed
      ? // With the Bays as they stand, so the room can tell one Damaged for this roll from those.
        claim('deterioration-bay', crawler.id, { ...patch, crawlerBays: fresh.crawlerBays ?? [] })
      : claim('deterioration', crawler.id, patch))
    if (answer !== 'made') return null
    letDiceGo(runId)
    letDiceGo(sheetDeterioration(crawler.id))
    return describeDeterioration(effect, bayRef === null ? null : bayName(bayRef))
  })
}
