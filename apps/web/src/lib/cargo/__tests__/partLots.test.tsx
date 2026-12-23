/**
 * A System or Module off its Mech is a lot that remembers which part it is, so
 * it can be repaired and fitted again (Core Book pp.246-249).
 */
import { describe, expect, test } from 'bun:test'
import { renderHook } from '@testing-library/react'
import type { CargoLot } from 'game-domain/schemas/cargoLot'
import { CargoLotSchema, makeUnitLot } from 'game-domain/schemas/cargoLot'
import type { Crawler } from 'game-domain/schemas/crawler'
import type { Mech } from 'game-domain/schemas/mech'
import { crawlerFixture, mechFixture } from '../../../components/__tests__/fixtures'
import { makeEntityStoreMock } from '../../../components/__tests__/mockEntityStore'
import { SHEET_FITTED } from '../../../replica/provenance'
import { lotOfInstalled, mountPart, partLot, partNamed, repairedLot } from '../partLots'
import { CRAWLER_KEPT_BY_MEDIATOR, useCargo } from '../useCargo'

const laser = (over: Partial<NonNullable<CargoLot['part']>> = {}): CargoLot => {
  const lot = partLot({ kind: 'system', slug: 'red-laser', ...over })
  if (lot === null) throw new Error('no Red Laser in the reference')
  return lot
}

// Copies taken back are counted by Mech for as long as the tab lives, so each boundary has its own.
let boundaries = 0

/** Both sides over a store that folds each write, so a second act reads the first. */
function boundary(
  mech: Partial<Mech>,
  crawler: Partial<Crawler>,
  options: { crawlerReadOnly?: boolean } = {}
) {
  const held = {
    mech: mechFixture({ id: `m-${++boundaries}`, ...mech }),
    crawler: crawlerFixture({ id: 'c', ...crawler })
  }
  const metas: unknown[] = []
  const store = makeEntityStoreMock({
    get: ((type: 'mech' | 'crawler') => held[type]) as never,
    // One Mech's own field is an edit that waits offline, never a transfer.
    update: (async (type: 'mech' | 'crawler', _id: string, patch: object) => {
      held[type] = { ...held[type], ...patch } as never
    }) as never,
    transfer: (async (
      ops: { updates: { type: 'mech' | 'crawler'; patch: object }[] },
      meta: unknown
    ) => {
      metas.push(meta)
      await Promise.resolve()
      for (const { type, patch } of ops.updates) held[type] = { ...held[type], ...patch } as never
    }) as never
  })
  const { result } = renderHook(() =>
    useCargo({ mech: held.mech, crawler: held.crawler, store, ...options })
  )
  return { held, metas, cargo: result.current }
}

describe('a part as a lot', () => {
  test('takes its Salvage Value in Slots, says it is Damaged, and passes the schema', () => {
    const lot = laser({ damaged: true })
    expect(lot).toMatchObject({ name: 'Red Laser (Damaged)', cat: 'SYSTEM', units: 3, tl: 1 })
    expect(CargoLotSchema.parse(lot)).toEqual(lot)
    expect(repairedLot(lot)).toMatchObject({ name: 'Red Laser' })
    expect(repairedLot(lot).part).toEqual({ kind: 'system', slug: 'red-laser' })
  })

  test('an installed copy leaves with its own condition; a Destroyed one leaves nothing', () => {
    const mech = mechFixture({
      id: 'm',
      systems: ['red-laser', 'red-laser', 'red-laser'],
      systemConditions: { 'red-laser#2': 'damaged', 'red-laser#3': 'destroyed' }
    })
    expect(lotOfInstalled(mech, 'system', 0)?.part).toEqual({ kind: 'system', slug: 'red-laser' })
    expect(lotOfInstalled(mech, 'system', 1)?.part).toEqual({
      kind: 'system',
      slug: 'red-laser',
      damaged: true
    })
    expect(lotOfInstalled(mech, 'system', 2)).toBeNull()
  })

  test('a Chassis, and a name the reference lacks, is no part to fit', () => {
    expect(partNamed('chassis', 'Mule', true)).toEqual({})
    expect(partNamed('system', 'Grandad’s Cannon', true)).toEqual({})
  })
})

describe('fitting a stored part', () => {
  test('it is mounted and the lot leaves, in one write; Undo takes both back', async () => {
    const lot = laser()
    const { held, cargo } = boundary({ systems: ['red-laser'] }, { cargoLots: [lot] })
    expect((await cargo.fit(lot.id, 'crawler')).ok).toBe(true)
    expect(held.mech.systems).toEqual(['red-laser', 'red-laser'])
    expect(held.crawler.cargoLots).toEqual([])
    expect((await cargo.unfit(lot, 'crawler')).ok).toBe(true)
    expect(held.mech.systems).toEqual(['red-laser'])
    expect(held.crawler.cargoLots).toEqual([lot])
  })

  test('two parts fitted before either is answered are both mounted', async () => {
    const lots = [laser(), laser()]
    const { held, cargo } = boundary({ systems: [] }, { cargoLots: lots })
    const [first, second] = await Promise.all(lots.map(lot => cargo.fit(lot.id, 'crawler')))
    expect([first?.ok, second?.ok]).toEqual([true, true])
    expect(held.mech.systems).toEqual(['red-laser', 'red-laser'])
    expect(held.crawler.cargoLots).toEqual([])
  })

  test('from the Mech’s own hold it is an edit of the Mech, which waits offline', async () => {
    const lot = laser()
    const held = mechFixture({ id: 'm', systems: [], cargoLots: [lot] })
    const wrote: string[] = []
    const store = makeEntityStoreMock({
      get: (() => held) as never,
      update: (async () => wrote.push('update')) as never,
      transfer: (async () => {
        throw new Error('offline')
      }) as never
    })
    const { result } = renderHook(() => useCargo({ mech: held, crawler: null, store }))
    expect((await result.current.fit(lot.id, 'mech')).ok).toBe(true)
    expect(wrote).toEqual(['update'])
  })

  test('a lot back in its hold by another way is not taken off the Mech a second time', async () => {
    const lot = laser()
    const { held, cargo } = boundary({ systems: ['red-laser'], cargoLots: [lot] }, {})
    expect(await cargo.unfit(lot, 'mech')).toEqual({
      ok: false,
      reason: 'Red Laser is back in the hold already.'
    })
    expect(held.mech.systems).toEqual(['red-laser'])
  })

  test('its own options come back with it where the Mech’s are another copy’s', async () => {
    const lot = laser({ choices: { model: ['B'] } })
    const itemChoices = { 'red-laser': { model: ['A'] } }
    const { held, cargo } = boundary({ systems: ['red-laser'], itemChoices, cargoLots: [lot] }, {})
    await cargo.fit(lot.id, 'mech')
    await cargo.unfit(lot, 'mech')
    expect(held.mech.cargoLots).toEqual([lot])
    expect(held.mech.itemChoices).toEqual(itemChoices)
  })

  test('options left by a part since gone give way to its own', () => {
    const own = { kind: 'system' as const, slug: 'red-laser', choices: { model: ['y'] } }
    const mech = mechFixture({
      id: 'm',
      systems: [],
      itemChoices: { 'red-laser': { model: ['x'] }, other: { model: ['z'] } }
    })
    expect(mountPart(mech, own).itemChoices).toEqual({
      'red-laser': { model: ['y'] },
      other: { model: ['z'] }
    })
    const { choices: _none, ...plain } = own
    expect(mountPart(mech, plain).itemChoices).toEqual({ other: { model: ['z'] } })
    // Another copy's, mounted beside it, stand.
    expect(mountPart({ ...mech, systems: ['red-laser'] }, own).itemChoices).toBeUndefined()
    // With none picked there, its own never land on the other: they wait in its lot.
    const bare = mechFixture({ id: 'm', systems: ['red-laser'] })
    expect(mountPart(bare, own).itemChoices).toBeUndefined()
  })

  test('Undo hands it back as it now is: marked Damaged since, or refused once Destroyed', async () => {
    const lot = laser()
    const { held, cargo } = boundary({ systems: [], cargoLots: [lot] }, {})
    await cargo.fit(lot.id, 'mech')
    held.mech = { ...held.mech, systemConditions: { 'red-laser': 'destroyed' } }
    expect((await cargo.unfit(lot, 'mech')).ok).toBe(false)
    held.mech = { ...held.mech, systemConditions: { 'red-laser': 'damaged' } }
    expect((await cargo.unfit(lot, 'mech')).ok).toBe(true)
    expect(held.mech.cargoLots).toMatchObject([{ id: lot.id, part: { damaged: true } }])
  })

  test('taken off since, its Undo leaves the copy that was there before it', async () => {
    const lot = laser()
    const { held, cargo } = boundary({ systems: ['red-laser'], cargoLots: [lot] }, {})
    await cargo.fit(lot.id, 'mech')
    held.mech = { ...held.mech, systems: ['red-laser'] }
    expect(await cargo.unfit(lot, 'mech')).toEqual({
      ok: false,
      reason: 'That part is no longer there.'
    })
    expect(held.mech.systems).toEqual(['red-laser'])
    expect(held.mech.cargoLots).toEqual([])
  })

  test('its Undo takes off the copy it fitted, not one put on after it', async () => {
    const lot = laser()
    const { held, cargo } = boundary({ systems: [], cargoLots: [lot] }, {})
    await cargo.fit(lot.id, 'mech')
    held.mech = {
      ...held.mech,
      systems: ['red-laser', 'red-laser'],
      systemConditions: { 'red-laser#2': 'damaged' }
    }
    expect((await cargo.unfit(lot, 'mech')).ok).toBe(true)
    expect(held.mech.cargoLots).toEqual([lot])
    expect(held.mech).toMatchObject({
      systems: ['red-laser'],
      systemConditions: { 'red-laser': 'damaged' }
    })
  })

  test('two fitted are both taken back, the first of them first', async () => {
    const [a, b] = [laser(), laser()]
    const { held, cargo } = boundary({ systems: ['red-laser'], cargoLots: [a, b] }, {})
    await cargo.fit(a.id, 'mech')
    await cargo.fit(b.id, 'mech')
    expect((await cargo.unfit(a, 'mech')).ok).toBe(true)
    expect((await cargo.unfit(b, 'mech')).ok).toBe(true)
    expect(held.mech.systems).toEqual(['red-laser'])
    expect(held.mech.cargoLots).toHaveLength(2)
  })

  test('the options picked on it go with it and come back', async () => {
    const itemChoices = { 'red-laser': { model: ['Heavy'] } }
    const from = mechFixture({ id: 'm', systems: ['red-laser'], itemChoices })
    const lot = lotOfInstalled(from, 'system', 0)
    if (lot === null) throw new Error('no lot')
    expect(CargoLotSchema.parse(lot)).toEqual(lot)
    const { held, cargo } = boundary({ systems: [], cargoLots: [lot] }, {})
    await cargo.fit(lot.id, 'mech')
    expect(held.mech.itemChoices).toEqual(itemChoices)
  })

  test('a Damaged one is refused until it is repaired, which the pool pays for', async () => {
    const lot = laser({ damaged: true })
    const { held, metas, cargo } = boundary(
      { systems: [], cargoLots: [lot] },
      { scrapPool: { tl1: 0, tl2: 4 } }
    )
    expect(await cargo.fit(lot.id, 'mech')).toMatchObject({
      ok: false,
      reason: 'Red Laser (Damaged) cannot be fitted until it is repaired.'
    })
    expect((await cargo.repairLot(lot.id, 'mech', 1, 1)).ok).toBe(true)
    expect(held.crawler.scrapPool).toMatchObject({ tl2: 3 })
    // Each log holds half of it, and takes neither back alone.
    expect(metas).toEqual([SHEET_FITTED])
    expect((await cargo.fit(lot.id, 'mech')).ok).toBe(true)
    expect(held.mech.systems).toEqual(['red-laser'])
    expect(held.mech.cargoLots).toEqual([])
  })

  test('with the crawler kept by the Mediator, a part in the Mech’s own Cargo still fits', async () => {
    const own = laser()
    const theirs = laser()
    const { cargo } = boundary(
      { systems: [], cargoLots: [own] },
      { cargoLots: [theirs] },
      { crawlerReadOnly: true }
    )
    expect(await cargo.fit(theirs.id, 'crawler')).toMatchObject({
      ok: false,
      reason: CRAWLER_KEPT_BY_MEDIATOR
    })
    expect((await cargo.fit(own.id, 'mech')).ok).toBe(true)
  })

  test('goods are not fitted, and a fit over the Slots says what it broke', async () => {
    const goods = makeUnitLot('Crate')
    const { cargo } = boundary({ cargoLots: [goods] }, {})
    expect((await cargo.fit(goods.id, 'mech')).ok).toBe(false)
    const lot = laser()
    const full = boundary(
      {
        chassisRef: 'mule',
        systems: Array.from({ length: 12 }, () => 'red-laser'),
        cargoLots: [lot]
      },
      {}
    )
    const fitted = await full.cargo.fit(lot.id, 'mech')
    expect(fitted.breaks?.map(b => b.stat)).toEqual(['systemSlots'])
  })
})
