/**
 * Solo Downtime's Crafting Bay and Trading Bay, in Play (r6 D4, D5, D6). Pure:
 * no React, no store, the dice injected.
 *
 *  - **Craft** (Core Book p.222): a Mech Chassis, System or Module of the
 *    crawler's Tech Level or lower (one higher once per Downtime for a Research
 *    Engineer, p.216) costs its Salvage Value in Scrap of its Tech Level or
 *    higher from the crawler's pool. Short, nothing is spent and the shortfall
 *    is said. Crafting spends Scrap in Play's panel alone (`DOWNTIME_RULINGS.craftSpends`;
 *    the crawler sheet's Crafting Bay opens the same panel, r7 D7):
 *    the Live Sheet's Manage Systems stays free hand-editing (surfaces §2).
 *  - **Trade** (p.223): after the availability roll the wares are picked at
 *    random at the rolled Tech Level (the rules allow random or the
 *    Mediator's choice), each one Choose-instead away from any other of its
 *    kind; Buy spends its price (its Salvage Value, less a Savvy Trader's 1
 *    Scrap, p.217) in Scrap of that Tech Level or higher and puts it in the Storage Bay (the crawler's hold).
 */

import { addCopy } from 'game-domain/itemCopies'
import type { CargoLot } from 'game-domain/schemas/cargoLot'
import { makeUnitLot } from 'game-domain/schemas/cargoLot'
import type { Crawler, ScrapPool } from 'game-domain/schemas/crawler'
import type { Mech } from 'game-domain/schemas/mech'
import type { EntityRef } from 'salvageunion-reference'
import { entityRef, getEntitySlug, SalvageUnionReference } from 'salvageunion-reference'
import { isNumericTechLevel } from 'salvageunion-reference/rules'
import { copyNow } from '../lib/cargo/mountsBack'
import { copiesOf, partNamed, unmountPart } from '../lib/cargo/partLots'
import type { PoolDraw } from '../lib/rules/crawlerEconomy'
import { drawFromPool, poolShortfall, refundDraws } from '../lib/rules/crawlerEconomy'
import type { TradingAvailability } from '../lib/rules/tradingBay'
import { researchCraftTl, tradePrice } from '../lib/rules/tradingBay'

/** What a bay makes or sells. */
export type WareKind = 'system' | 'module' | 'chassis'

/** One thing to craft or buy: its slug, name, Tech Level, Salvage Value and price. */
export type Ware = {
  kind: WareKind
  slug: string
  name: string
  tl: number
  salvageValue: number
  /** What it costs here, in Scrap of its Tech Level or higher. */
  price: number
  /** Its reference entity, for its Mention. */
  ref: EntityRef
}

function waresOf(kind: WareKind): Ware[] {
  const all =
    kind === 'system'
      ? SalvageUnionReference.Systems.all()
      : kind === 'module'
        ? SalvageUnionReference.Modules.all()
        : SalvageUnionReference.Chassis.all()
  return all.flatMap(item => {
    const tl = item.techLevel
    if (typeof tl !== 'number' || !isNumericTechLevel(tl)) return []
    return [
      {
        kind,
        slug: getEntitySlug(item),
        name: item.name,
        tl,
        salvageValue: item.salvageValue,
        price: item.salvageValue,
        ref: entityRef(item)
      }
    ]
  })
}

const byTlThenName = (a: Ware, b: Ware) => a.tl - b.tl || a.name.localeCompare(b.name)

/**
 * What a Crafting Bay of `crawlerTl` makes (p.222), lowest Tech Level first,
 * and at one level higher what the type's Research Engineer does (p.216).
 */
export function craftables(crawlerTl: number, typeRef?: string): Ware[] {
  const top = researchCraftTl(crawlerTl, typeRef) ?? crawlerTl
  return [...waresOf('system'), ...waresOf('module'), ...waresOf('chassis')]
    .filter(w => w.tl <= top)
    .sort(byTlThenName)
}

/** The craftables whose name holds `query`, at most `limit`; none for an empty query. */
export function findCraftables(
  crawlerTl: number,
  query: string,
  typeRef?: string,
  limit = 8
): Ware[] {
  const q = query.trim().toLowerCase()
  if (q.length === 0) return []
  return craftables(crawlerTl, typeRef)
    .filter(w => w.name.toLowerCase().includes(q))
    .slice(0, limit)
}

/** Every ware of a kind at exactly `tl`, at this type's price, A–Z: what Choose instead lists. */
export function waresAt(kind: WareKind, tl: number, typeRef?: string): Ware[] {
  return waresOf(kind)
    .filter(w => w.tl === tl)
    .map(w => ({ ...w, price: tradePrice(w.salvageValue, typeRef) }))
    .sort(byTlThenName)
}

/** A ware's price paid in Scrap of its Tech Level or higher (pp.222-223). */
export type Spend =
  | { ok: true; pool: ScrapPool; draws: PoolDraw[] }
  | { ok: false; short: number; tl: number }

/** Spend a ware's price from the pool, all or nothing; short, how much is missing. */
export function spendFor(pool: ScrapPool, ware: Pick<Ware, 'tl' | 'price'>): Spend {
  const drawn = drawFromPool(pool, ware.tl, ware.price)
  if (drawn === null)
    return { ok: false, short: poolShortfall(pool, ware.tl, ware.price), tl: ware.tl }
  return { ok: true, pool: drawn.pool, draws: drawn.draws }
}

/**
 * How much Scrap of a ware's Tech Level or higher the pool lacks to pay for
 * it; 0 when it can (r8 D1: a Buy or Craft it cannot pay is off, with this).
 */
export function shortOf(pool: ScrapPool, ware: Pick<Ware, 'tl' | 'price'>): number {
  return poolShortfall(pool, ware.tl, ware.price)
}

/** The kinds a trading table's band offers (p.217, p.223), in the order it names them. */
function offeredKinds(availability: TradingAvailability): WareKind[] {
  switch (availability) {
    case 'chassis-system-and-module':
      return ['chassis', 'system', 'module']
    case 'chassis-and-system':
      return ['chassis', 'system']
    case 'chassis-and-module':
      return ['chassis', 'module']
    case 'chassis':
      return ['chassis']
    case 'system-and-module':
      return ['system', 'module']
    case 'system':
      return ['system']
    case 'module':
      return ['module']
    case 'nothing':
      return []
  }
}

/**
 * The wares for sale this Downtime: one of each kind the band offers, picked
 * at random at `tl` (`pick(n)` answers 1..n, the injected die). A kind with
 * nothing at that Tech Level offers nothing.
 */
export function tradeOffers(
  availability: TradingAvailability,
  tl: number,
  pick: (n: number) => number,
  typeRef?: string
): Ware[] {
  return offeredKinds(availability).flatMap(kind => {
    const all = waresAt(kind, tl, typeRef)
    if (all.length === 0) return []
    const chosen = all[Math.min(all.length, Math.max(1, pick(all.length))) - 1]
    return chosen ? [chosen] : []
  })
}

/** A ware in the Storage Bay: a lot in the crawler's hold, its Salvage Value in Slots. */
function storedLot(ware: Ware): CargoLot {
  return {
    ...makeUnitLot(ware.name, {
      cat: 'SYSTEM',
      units: Math.max(1, ware.salvageValue),
      tl: ware.tl
    }),
    ...partNamed(ware.kind, ware.name, false)
  }
}

/** The crawler's patch for a spend that stores the ware. */
export function storePatch(
  crawler: Pick<Crawler, 'cargoLots'>,
  pool: ScrapPool,
  ware: Ware
): Pick<Crawler, 'scrapPool' | 'cargoLots'> {
  return { scrapPool: pool, cargoLots: [...(crawler.cargoLots ?? []), storedLot(ware)] }
}

/** The mech's patch that mounts a crafted System or Module (a chassis never mounts). */
export function installPatch(
  mech: Parameters<typeof addCopy>[0],
  ware: Ware
): Partial<Mech> | null {
  return ware.kind === 'chassis' ? null : addCopy(mech, ware.kind, ware.slug)
}

/** One unit's share of a craft, as `store.transfer` takes it. */
export type CraftUpdate =
  | { type: 'crawler'; id: string; patch: Partial<Crawler> }
  | { type: 'mech'; id: string; patch: Partial<Mech> }

/** What a craft wrote, so its Undo takes both halves back. */
export type Crafted = {
  ware: Ware
  draws: readonly PoolDraw[]
  /** The mech it went onto, or null when it went into the hold as `lotId`. */
  mechId: string | null
  /** How many copies that left on the mech: with fewer there since, one has been taken off. */
  copies?: number
  /** When, by this tab's clock. */
  at?: number
  lotId: string | null
}

/**
 * A craft as ONE change (r7 D6, SB7-15): the Scrap it spends and the item it
 * makes, mounted or stored, in one batch, so one Undo reverts both. Short,
 * nothing is written and the shortfall is said.
 */
export function craftUpdates(
  crawler: Crawler,
  mech: Mech | null,
  ware: Ware,
  install: boolean
):
  | { ok: false; short: number; tl: number }
  | { ok: true; updates: CraftUpdate[]; crafted: Crafted } {
  const spent = spendFor(crawler.scrapPool ?? {}, ware)
  if (!spent.ok) return spent
  const mount = install && mech ? installPatch(mech, ware) : null
  if (mount && mech) {
    return {
      ok: true,
      updates: [
        { type: 'crawler', id: crawler.id, patch: { scrapPool: spent.pool } },
        { type: 'mech', id: mech.id, patch: mount }
      ],
      crafted: {
        ware,
        draws: spent.draws,
        mechId: mech.id,
        copies: copiesOf({ ...mech, ...mount }, mountedAs(ware)),
        at: Date.now(),
        lotId: null
      }
    }
  }
  const stored = storePatch(crawler, spent.pool, ware)
  return {
    ok: true,
    updates: [{ type: 'crawler', id: crawler.id, patch: stored }],
    crafted: {
      ware,
      draws: spent.draws,
      mechId: null,
      lotId: stored.cargoLots?.at(-1)?.id ?? null
    }
  }
}

/** The part a mounted ware is. */
const mountedAs = ({ kind, slug }: Ware) =>
  ({ kind: kind === 'module' ? 'module' : 'system', slug }) as const

/**
 * The craft's Undo, as one batch against the units as they are now: its Scrap
 * back in the pool, and the item off the mech or out of the hold. Null once the
 * item is no longer where the craft put it (fitted, moved, taken off).
 */
export function uncraftUpdates(
  crawler: Crawler,
  mech: Mech | null,
  crafted: Crafted
): CraftUpdate[] | null {
  const { ware, draws, mechId, copies, at = 0, lotId } = crafted
  if (lotId !== null && !crawler.cargoLots?.some(lot => lot.id === lotId)) return null
  const crawlerPatch: Partial<Crawler> = { scrapPool: refundDraws(crawler.scrapPool ?? {}, draws) }
  if (lotId !== null) crawlerPatch.cargoLots = (crawler.cargoLots ?? []).filter(l => l.id !== lotId)
  const updates: CraftUpdate[] = [{ type: 'crawler', id: crawler.id, patch: crawlerPatch }]
  if (mechId !== null && mech !== null && mech.id === mechId) {
    const copy = copies && copyNow(mech.id, ware.slug, copies, at)
    const patch = unmountPart(mech, mountedAs(ware), copy)
    if (patch === null) return null
    updates.push({ type: 'mech', id: mech.id, patch })
  }
  return updates
}
