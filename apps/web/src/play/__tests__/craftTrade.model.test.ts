import { describe, expect, test } from 'bun:test'
import type { Crawler } from 'game-domain/schemas/crawler'
import { crawlerFixture, mechFixture } from '../../components/__tests__/fixtures'
import {
  craftables,
  craftUpdates,
  findCraftables,
  installPatch,
  shortOf,
  spendFor,
  storePatch,
  uncraftUpdates
} from '../craftTrade.model'

/** Solo Downtime's Crafting and Trading Bays (Core Book pp.222-223, r6 D5, D6). */
describe('crafting', () => {
  test('a Crafting Bay makes Chassis, Systems and Modules of its Tech Level or lower', () => {
    expect(craftables(1).every(w => w.tl === 1)).toBe(true)
    expect(craftables(2).some(w => w.tl === 2)).toBe(true)
    expect(craftables(2).every(w => w.tl <= 2)).toBe(true)
    expect(findCraftables(1, 'mule').map(w => w.kind)).toEqual(['chassis'])
    // An Engineering crawler's Research Engineer makes one a level higher (p.216).
    expect(craftables(2, 'engineering').at(-1)?.tl).toBe(3)
    expect(findCraftables(6, '')).toEqual([])
    expect(findCraftables(1, 'armour plating').map(w => w.name)).toContain('Armour Plating')
  })

  test('crafting spends its Salvage Value in Scrap of its Tech Level or higher, or says the shortfall', () => {
    const ware = { tl: 2, price: 5 }
    expect(spendFor({ tl1: 9, tl2: 3, tl3: 4 }, ware)).toMatchObject({
      ok: true,
      pool: { tl1: 9, tl2: 0, tl3: 2 }
    })
    expect(spendFor({ tl1: 9, tl2: 3 }, ware)).toEqual({ ok: false, short: 2, tl: 2 })
  })

  test('what a ware lacks is known before the press: 0 when the pool pays it (r8 D1)', () => {
    const ware = { tl: 2, price: 5 }
    expect(shortOf({ tl1: 9, tl2: 3 }, ware)).toBe(2)
    expect(shortOf({ tl2: 3, tl3: 2 }, ware)).toBe(0)
    expect(shortOf({}, ware)).toBe(5)
  })

  test('a crafted ware mounts on the mech, or goes into the hold', () => {
    const [ware] = findCraftables(1, 'armour plating')
    if (!ware) throw new Error('no Armour Plating')
    expect(installPatch({ systems: ['a'], modules: [] }, ware)).toEqual({
      systems: ['a', ware.slug]
    })
    const stored = storePatch({ cargoLots: [] }, { tl1: 1 }, ware)
    expect(stored.scrapPool).toEqual({ tl1: 1 })
    expect(stored.cargoLots?.[0]).toMatchObject({ name: ware.name, cat: 'SYSTEM', tl: ware.tl })
  })
})

// r7 D6 (SB7-15): undoing a craft took the item back and kept the Scrap spent.
describe('a craft is one change', () => {
  const [ware] = findCraftables(1, 'armour plating')
  if (!ware) throw new Error('no Armour Plating')
  const crawler = crawlerFixture({ id: 'c', name: 'Calypso', techLevel: 1, scrapPool: { tl1: 8 } })
  const mech = mechFixture({ id: 'm', name: 'Reaver', systems: ['x'] })

  test('mounted, the Scrap and the item go in one batch; its Undo takes both back', () => {
    const done = craftUpdates(crawler, mech, ware, true)
    if (!done.ok) throw new Error('short')
    expect(done.updates).toEqual([
      { type: 'crawler', id: 'c', patch: { scrapPool: { tl1: 8 - ware.salvageValue } } },
      { type: 'mech', id: 'm', patch: { systems: ['x', ware.slug] } }
    ])
    const after = { ...crawler, scrapPool: { tl1: 8 - ware.salvageValue } }
    const back = uncraftUpdates(after, { ...mech, systems: ['x', ware.slug] }, done.crafted)
    expect(back).toEqual([
      { type: 'crawler', id: 'c', patch: { scrapPool: { tl1: 8 } } },
      { type: 'mech', id: 'm', patch: { systems: ['x'] } }
    ])
  })

  test('stored, its Undo puts the Scrap back and takes the lot out of the hold', () => {
    const done = craftUpdates(crawler, null, ware, false)
    if (!done.ok) throw new Error('short')
    expect(done.updates).toHaveLength(1)
    const stored = done.updates[0]?.patch as Pick<Crawler, 'cargoLots' | 'scrapPool'>
    const back = uncraftUpdates({ ...crawler, ...stored }, null, done.crafted)
    expect(back).toEqual([
      { type: 'crawler', id: 'c', patch: { scrapPool: { tl1: 8 }, cargoLots: [] } }
    ])
  })

  test('once the item has left where the craft put it, nothing is taken back', () => {
    const stored = craftUpdates(crawler, null, ware, false)
    const mounted = craftUpdates(crawler, mech, ware, true)
    if (!stored.ok || !mounted.ok) throw new Error('short')
    // Fitted from the Storage Bay since; taken off the Mech since.
    expect(uncraftUpdates({ ...crawler, cargoLots: [] }, null, stored.crafted)).toBeNull()
    expect(uncraftUpdates(crawler, mech, mounted.crafted)).toBeNull()
    // Beside a copy the Mech already had, which stays.
    const one = { ...mech, systems: [ware.slug] }
    const second = craftUpdates(crawler, one, ware, true)
    if (!second.ok) throw new Error('short')
    expect(uncraftUpdates(crawler, one, second.crafted)).toBeNull()
  })

  test('short, nothing is written', () => {
    expect(craftUpdates({ ...crawler, scrapPool: {} }, mech, ware, true)).toMatchObject({
      ok: false
    })
  })
})
