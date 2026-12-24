/**
 * Every write the mech's sheet makes goes through `useMechSheetActions`: each
 * handler reads the freshest record and writes only what it changes.
 */

import { afterEach, describe, expect, test } from 'bun:test'
import { act, renderHook } from '@testing-library/react'
import { keptWithLoadout } from 'game-domain/itemCopies'
import type { CargoLot } from 'game-domain/schemas/cargoLot'
import type { Crawler } from 'game-domain/schemas/crawler'
import type { Mech } from 'game-domain/schemas/mech'
import { crawlerFixture, mechFixture } from '../../../components/__tests__/fixtures'
import { makeEntityStoreMock } from '../../../components/__tests__/mockEntityStore'
import { toast } from '../../../components/index'
import type { UseCargoResult } from '../../../lib/cargo/useCargo'
import { libCargoCopy } from '../../../messages/lib-cargo'
import { LIVE_SHEET_MANUAL, LIVE_SHEET_OVERRIDE } from '../../../replica/provenance'
import type { UnitsState } from '../../../replica/units'
import { swapLoadout } from '../loadoutSwap.model'
import { useMechSheetActions } from '../mechSheetActions.model'

type Write = { fields: Partial<Mech>; meta: unknown }

/** The hook on `mech`, its store answering with the latest write folded over it. */
function actionsFor(
  start: Mech,
  over: { crawler?: Crawler; locked?: string; refused?: boolean } = {}
) {
  let current = start
  const held = { crawler: over.crawler }
  const writes: Write[] = []
  const storeState = {
    ...makeEntityStoreMock({ mechs: [start] }).getState(),
    get: (type: string, id: string) => {
      if (type === 'crawler') return held.crawler ?? null
      return type === 'mech' && id === start.id ? current : null
    },
    update: async (type: string, _id: string, fields: Partial<Mech>, meta: unknown) => {
      if (over.refused) throw new Error('refused')
      if (type === 'crawler' && held.crawler) {
        await Promise.resolve()
        held.crawler = { ...held.crawler, ...(fields as Partial<Crawler>) }
        return
      }
      writes.push({ fields, meta })
      current = { ...current, ...fields }
    }
  } as unknown as UnitsState
  const store = Object.assign(() => storeState, { getState: () => storeState })
  const stored: { to: 'bay' | 'hold'; lot: CargoLot }[] = []
  const put = (to: 'bay' | 'hold') => async (lot: CargoLot) => {
    stored.push({ to, lot })
    return { ok: false as const, reason: '' }
  }
  const cargo = {
    crawlerLocked: over.locked ?? null,
    addCrawlerLot: put('bay'),
    addMechLot: put('hold')
  } as unknown as UseCargoResult
  const { result } = renderHook(() =>
    useMechSheetActions({
      mech: start,
      store: store as never,
      storeState,
      crawler: over.crawler ?? null,
      cargo
    })
  )
  return { result, writes, stored, held }
}

/** The hook over a server-first store: a write shows only once it is answered (`let`). */
function slowActionsFor(start: Mech) {
  let held = start
  const out: (() => void)[] = []
  const storeState = {
    ...makeEntityStoreMock({ mechs: [start] }).getState(),
    get: (type: string) => (type === 'mech' ? held : null),
    update: (_type: string, _id: string, fields: Partial<Mech>) =>
      new Promise<void>(resolve => {
        out.push(() => {
          held = { ...held, ...fields }
          resolve()
        })
      })
  } as unknown as UnitsState
  const store = Object.assign(() => storeState, { getState: () => storeState })
  const { result } = renderHook(() =>
    useMechSheetActions({
      mech: start,
      store: store as never,
      storeState,
      crawler: null,
      cargo: { crawlerLocked: null } as unknown as UseCargoResult
    })
  )
  return {
    result,
    now: () => held,
    put: (fields: Partial<Mech>) => {
      held = { ...held, ...fields }
    },
    let: () => act(async () => out.shift()?.())
  }
}

const GONE = libCargoCopy('partIsGone')

const MULE = mechFixture({
  id: 'mech-1',
  systems: ['salvaging-drill'],
  modules: ['survey-scanner', 'survey-scanner']
})

describe('Store it, beside a removal’s Undo (Core Book p.228)', () => {
  const storeIt = () =>
    toast.getToasts().find(line => String(line.id).startsWith('undo:mech-1'))?.cancel
  afterEach(() => {
    toast.dismiss()
  })

  test('puts the part in the Mech’s Cargo, a change of its own sheet that Undo walks back', async () => {
    const { result, stored } = actionsFor(MULE, { crawler: crawlerFixture({ id: 'c' }) })
    await act(async () => result.current.removeItem('module', 1))
    expect(storeIt()?.label).toBe('Store it')
    await act(async () => storeIt()?.onClick(new MouseEvent('click')))
    expect(stored).toMatchObject([
      { to: 'hold', lot: { part: { kind: 'module', slug: 'survey-scanner' } } }
    ])
  })

  test('stores nothing once the part is back on the Mech, put there from another tab', async () => {
    const { result, now, put, let: go } = slowActionsFor(MULE)
    act(() => result.current.removeItem('module', 1))
    await go()
    expect(now().modules).toEqual(['survey-scanner'])
    put({ modules: MULE.modules })
    // The stub's Cargo would throw were the part stored.
    await act(async () => storeIt()?.onClick(new MouseEvent('click')))
    const back = libCargoCopy('partIsMounted', { name: 'Survey Scanner' })
    expect(toast.getToasts().some(line => 'title' in line && line.title === back)).toBe(true)
  })

  test('stores a Damaged part though a new copy of it has gone on since', async () => {
    const damaged = { ...MULE, moduleConditions: { 'survey-scanner#2': 'damaged' as const } }
    const { result, stored } = actionsFor(damaged)
    await act(async () => result.current.removeItem('module', 1))
    await act(async () => result.current.addItem('module', 'survey-scanner'))
    await act(async () => storeIt()?.onClick(new MouseEvent('click')))
    expect(stored).toMatchObject([{ lot: { part: { slug: 'survey-scanner', damaged: true } } }])
  })

  test('stores nothing where the removal is refused: the part is still on the Mech', async () => {
    const { result, stored } = actionsFor(MULE, { refused: true })
    await act(async () => {
      result.current.removeItem('module', 1)
      storeIt()?.onClick(new MouseEvent('click'))
    })
    expect(stored).toEqual([])
  })

  test('is not offered for a Destroyed part', async () => {
    const { result } = actionsFor({ ...MULE, moduleConditions: { 'survey-scanner': 'destroyed' } })
    await act(async () => result.current.removeItem('module', 0))
    expect(storeIt()).toBeUndefined()
  })
})

describe('useMechSheetActions', () => {
  test('a pinned maximum is written as an override, and an unchanged one not at all', async () => {
    const { result, writes } = actionsFor(mechFixture({ id: 'mech-1', maxSpOverride: 10 }))
    await act(async () => {
      result.current.overrideMechMax({ maxSpOverride: 10 })
    })
    expect(writes).toEqual([])
    await act(async () => {
      result.current.overrideMechMax({ maxSpOverride: 12 })
    })
    expect(writes).toEqual([{ fields: { maxSpOverride: 12 }, meta: LIVE_SHEET_OVERRIDE }])
  })

  test('adding stacks on the freshest loadout, a system or a module', async () => {
    const { result, writes } = actionsFor(MULE)
    await act(async () => {
      result.current.addItem('system', 'salvaging-drill')
      result.current.addItem('module', 'ai-co-pilot')
    })
    expect(writes.map(w => w.fields)).toEqual([
      { systems: ['salvaging-drill', 'salvaging-drill'] },
      { modules: ['survey-scanner', 'survey-scanner', 'ai-co-pilot'] }
    ])
    expect(writes.every(w => w.meta === LIVE_SHEET_MANUAL)).toBe(true)
  })

  test("removing a module's last copy takes its picks with it; a copy left keeps them", async () => {
    const mech = { ...MULE, itemChoices: { 'survey-scanner': { mode: ['wide'] } } }
    const { result, writes } = actionsFor(mech)
    await act(async () => {
      result.current.removeItem('module', 0)
    })
    expect(writes[0]?.fields).toEqual({ modules: ['survey-scanner'] })
    await act(async () => {
      result.current.removeItem('module', 0)
    })
    expect(writes[1]?.fields).toEqual({ modules: [], itemChoices: {} })
  })

  test('a condition is set, and uses never go below zero', async () => {
    const { result, writes } = actionsFor(MULE)
    await act(async () => {
      await result.current.setItemCondition('system', 'salvaging-drill', 'damaged')
    })
    expect(writes[0]?.fields).toEqual({ systemConditions: { 'salvaging-drill': 'damaged' } })
    await act(async () => {
      await result.current.setItemCondition('module', 'survey-scanner', 'damaged')
    })
    expect(writes[1]?.fields).toEqual({ moduleConditions: { 'survey-scanner': 'damaged' } })
    await act(async () => {
      await result.current.setItemUses('salvaging-drill', -2)
    })
    expect(writes[2]?.fields).toEqual({ itemUses: { 'salvaging-drill': 0 } })
  })

  test('a repair with no crawler to pay from sets the item intact and spends nothing', async () => {
    const mech = { ...MULE, moduleConditions: { 'survey-scanner': 'damaged' as const } }
    const { result, writes } = actionsFor(mech)
    await act(async () => {
      await result.current.repairItem('module', 'survey-scanner', 1, 2)
    })
    expect(writes.map(w => w.fields)).toEqual([
      { moduleConditions: { 'survey-scanner': 'intact' } }
    ])
  })

  test('two repairs pressed together are both paid for', async () => {
    const crawler = crawlerFixture({ id: 'c', scrapPool: { tl1: 10 } })
    const worn = {
      ...MULE,
      systemConditions: { 'salvaging-drill': 'damaged' as const },
      moduleConditions: { 'survey-scanner': 'damaged' as const }
    }
    const { result, held } = actionsFor(worn, { crawler })
    await act(async () => {
      await Promise.all([
        result.current.repairItem('module', 'survey-scanner', 1, 2),
        result.current.repairItem('system', 'salvaging-drill', 1, 3)
      ])
    })
    expect(held.crawler?.scrapPool).toEqual({ tl1: 5 })
  })

  test('two copies removed before either is answered: each goes, with its own condition', async () => {
    const {
      result,
      now,
      let: go
    } = slowActionsFor({
      ...MULE,
      moduleConditions: { 'survey-scanner': 'damaged' }
    })
    act(() => {
      result.current.removeItem('module', 1)
      // The same copy pressed twice is one removal.
      result.current.removeItem('module', 1)
    })
    await go()
    expect(now().modules).toEqual(['survey-scanner'])
    act(() => {
      result.current.addItem('module', 'ai-co-pilot')
      result.current.removeItem('module', 0)
    })
    await go()
    await go()
    expect(now().modules).toEqual(['ai-co-pilot'])
    expect(now().moduleConditions).toEqual({})
  })

  test('a copy whose key an earlier removal moved is still the same copy, pressed again', async () => {
    const {
      result,
      now,
      let: go
    } = slowActionsFor({
      ...MULE,
      modules: ['survey-scanner', 'survey-scanner', 'survey-scanner'],
      moduleConditions: { 'survey-scanner#3': 'damaged' }
    })
    act(() => {
      result.current.removeItem('module', 0)
      result.current.removeItem('module', 1)
    })
    await go()
    // The second is the first on screen now, its own removal still out.
    act(() => result.current.removeItem('module', 0))
    await go()
    await go()
    expect(now().modules).toEqual(['survey-scanner'])
    expect(now().moduleConditions).toEqual({ 'survey-scanner': 'damaged' })
    act(() => result.current.removeItem('module', 0))
    await go()
    expect(now().modules).toEqual([])
    toast.dismiss()
  })

  test('a removal that finds its part gone says so, and neither Undo nor Store it makes one', async () => {
    const { result, now, put, let: go } = slowActionsFor({ ...MULE, modules: ['survey-scanner'] })
    act(() => {
      result.current.addItem('system', 'red-laser')
      result.current.removeItem('module', 0)
    })
    put({ modules: [] })
    await go()
    await go()
    expect(toast.getToasts().some(line => 'title' in line && line.title === GONE)).toBe(true)
    const line = toast.getToasts().find(each => String(each.id).startsWith('undo:mech-1'))
    // The stub's Cargo would throw were the part stored.
    await act(async () => line?.cancel?.onClick(new MouseEvent('click')))
    await act(async () => line?.action?.onClick(new MouseEvent('click')))
    await go()
    expect(now().modules).toEqual([])
    toast.dismiss()
  })

  test('a whole new loadout waits for a mark still on its way, and keeps it', async () => {
    const {
      result,
      now,
      let: go
    } = slowActionsFor({
      ...MULE,
      moduleConditions: { 'survey-scanner#2': 'damaged' }
    })
    let back: (() => void) | null = null
    act(() => {
      void result.current.setItemUses('salvaging-drill', 1)
      void result.current.setItemCondition('module', 'survey-scanner', 'damaged')
      swapLoadout(
        result.current.patchMech,
        was => {
          const next = { systems: was.systems, modules: ['survey-scanner'] }
          return { ...next, ...keptWithLoadout(was, next) }
        },
        (_wrote, undo) => (back = undo)
      )
    })
    await go()
    // Said only once its own write is out: a toast before it would leave with it.
    expect(back).toBeNull()
    for (let i = 0; i < 2; i++) await go()
    expect(now()).toMatchObject({
      modules: ['survey-scanner'],
      itemUses: { 'salvaging-drill': 1 },
      moduleConditions: { 'survey-scanner': 'damaged' }
    })
    act(() => back?.())
    await go()
    expect(now().modules).toEqual(MULE.modules)
    expect(now().moduleConditions).toEqual({
      'survey-scanner': 'damaged',
      'survey-scanner#2': 'damaged'
    })
  })

  test('the Undo of a Destroyed mark leaves a copy that is another by now', async () => {
    const start = { ...MULE, moduleConditions: { 'survey-scanner#2': 'damaged' as const } }
    const { result, now, put, let: go } = slowActionsFor(start)
    act(() => void result.current.setItemCondition('module', 'survey-scanner#2', 'destroyed'))
    await go()
    expect(now().moduleConditions).toEqual({ 'survey-scanner#2': 'destroyed' })
    // Another screen takes the first off: the Destroyed one is the first now.
    put({ modules: ['survey-scanner'], moduleConditions: { 'survey-scanner': 'destroyed' } })
    const undo = toast.getToasts().find(line => 'action' in line && line.action)
    await act(async () => undo?.action?.onClick(new MouseEvent('click')))
    await go()
    expect(now().moduleConditions).toEqual({ 'survey-scanner': 'destroyed' })
    toast.dismiss()
  })

  test('quirk, appearance and description save trimmed, and blank clears them', async () => {
    const { result, writes } = actionsFor(MULE)
    await act(async () => {
      result.current.saveQuirk('  Leaks oil ')
      result.current.saveAppearance('   ')
      result.current.saveDescription('Rust red')
    })
    expect(writes.map(w => w.fields)).toEqual([
      { quirk: 'Leaks oil' },
      { appearance: undefined },
      { description: 'Rust red' }
    ])
  })
})
