/**
 * The sheet's Undo stays in its own tab, and Redo puts back what it undid
 * (r5 C2): Ctrl+Z reaches only the changes this tab made.
 */

import { beforeEach, describe, expect, test } from 'bun:test'
import { crawlerFixture, mechFixture } from '../../../components/__tests__/fixtures'
import { resetStores } from '../../../replica/__tests__/resetStores'
import { withSignedInBackend } from '../../../replica/__tests__/signedInBackend'
import { LIVE_SHEET_MANUAL, PLAY_TXN } from '../../../replica/provenance'
import { useUnits } from '../../../replica/units'
import type { LogChange } from '../changeLog.model'
import { sheetKey } from '../sheetKey.model'
import { lastUndoableHere } from '../sheetUndo.model'

withSignedInBackend()

beforeEach(() => {
  resetStores()
})

const key = (over: Partial<KeyboardEvent>) =>
  sheetKey({ key: 'z', ctrlKey: false, metaKey: false, shiftKey: false, altKey: false, ...over })

describe('sheetKey', () => {
  test('Ctrl+Z undoes; Ctrl+Shift+Z and Ctrl+Y redo', () => {
    expect(key({ ctrlKey: true })).toBe('undo')
    expect(key({ metaKey: true })).toBe('undo')
    expect(key({ ctrlKey: true, shiftKey: true, key: 'Z' })).toBe('redo')
    expect(key({ ctrlKey: true, key: 'y' })).toBe('redo')
    expect(key({ key: 'z' })).toBeNull()
    expect(key({ ctrlKey: true, altKey: true })).toBeNull()
    expect(key({ ctrlKey: true, key: 'x' })).toBeNull()
  })
})

const change = (id: string): LogChange => ({
  id,
  ts: 1,
  kind: 'manual',
  state: 'applied',
  lines: [],
  fields: [{ field: 'currentSP', before: 5, after: 4 }]
})

describe('lastUndoableHere', () => {
  test("takes back the newest change this tab made, never another tab's", async () => {
    const units = useUnits.getState()
    await units.adopt('mech', mechFixture({ id: 'm1', currentSP: 5 }))
    // This tab's own write makes an op whose id the log names its change by.
    const ids: string[] = []
    const send = globalThis.crypto.randomUUID.bind(globalThis.crypto)
    const spy = () => {
      const made = send()
      ids.push(made)
      return made
    }
    globalThis.crypto.randomUUID = spy as typeof globalThis.crypto.randomUUID
    try {
      await units.update('mech', 'm1', { currentSP: 4 }, LIVE_SHEET_MANUAL).catch(() => {})
    } finally {
      globalThis.crypto.randomUUID = send as typeof globalThis.crypto.randomUUID
    }
    const mine = ids.find(each => lastUndoableHere([change(each)]) !== undefined)
    expect(mine).toBeDefined()
    // Another tab's change is newer in the log, yet Ctrl+Z here passes it by.
    const theirs = change('from-another-tab')
    expect(lastUndoableHere([theirs, change(mine ?? '')])?.id).toBe(mine)
    expect(lastUndoableHere([theirs])).toBeUndefined()
    // One already taken back here is passed by too.
    expect(lastUndoableHere([change(mine ?? '')], new Set([mine ?? '']))).toBeUndefined()
  })
})

describe('Redo in the ⋯ menu (r7 G8)', () => {
  test.each(['update', 'transfer'] as const)(
    'what was undone is offered by name until the sheet’s next change (%s)',
    async how => {
      const { act, renderHook } = await import('@testing-library/react')
      const { useSheetUndo } = await import('../sheetUndo.model')
      const units = useUnits.getState()
      await units.adopt('mech', mechFixture({ id: 'm-redo', systems: ['armour-plating'] }))
      const { result } = renderHook(() =>
        useSheetUndo({
          kind: 'mech',
          id: 'm-redo',
          gameId: null,
          storeState: useUnits.getState(),
          defaults: {},
          blocked: false
        })
      )
      expect(result.current.redoNext).toBeNull()
      const added: LogChange = {
        ...change('c-add'),
        fields: [{ field: 'systems', before: [], after: ['armour-plating'] }]
      }
      await act(async () => {
        await result.current.reverse(added, { done: 'Removed Armour Plating.' } as never)
      })
      expect(result.current.redoNext?.what).toBe('add Armour Plating')
      // Another change to the sheet ends it.
      await act(async () => {
        const { update, transfer } = useUnits.getState()
        const patch = { currentSP: 3 }
        await (how === 'update'
          ? update('mech', 'm-redo', patch, LIVE_SHEET_MANUAL)
          : transfer({ updates: [{ type: 'mech', id: 'm-redo', patch }] }, LIVE_SHEET_MANUAL)
        ).catch(() => {})
      })
      expect(result.current.redoNext).toBeNull()
    }
  )
})

describe('Undo of a part moved to or from the crawler', () => {
  test('its other half made elsewhere, nothing is written: no part lost, none made twice', async () => {
    const { act, renderHook } = await import('@testing-library/react')
    const { useSheetUndo } = await import('../sheetUndo.model')
    await useUnits.getState().adopt('mech', mechFixture({ id: 'm-half', systems: ['red-laser'] }))
    const { result } = renderHook(() =>
      useSheetUndo({
        kind: 'mech',
        id: 'm-half',
        gameId: null,
        storeState: useUnits.getState(),
        defaults: {},
        blocked: false
      })
    )
    const fitted: LogChange = {
      ...change('c-fit'),
      halved: true,
      fields: [{ field: 'systems', before: [], after: ['red-laser'] }]
    }
    await act(async () => {
      await result.current.reverse(fitted, { done: 'Removed Red Laser.' } as never)
    })
    expect(useUnits.getState().get('mech', 'm-half')?.systems).toEqual(['red-laser'])
    expect(result.current.redoNext).toBeNull()
  })
})

describe('a double press on a Change Log line', () => {
  test('puts the part back once; undone again after a Redo, it goes back once more', async () => {
    const { act, renderHook } = await import('@testing-library/react')
    const { useSheetUndo } = await import('../sheetUndo.model')
    await useUnits.getState().adopt('mech', mechFixture({ id: 'm-twice', systems: [] }))
    const { result } = renderHook(() =>
      useSheetUndo({
        kind: 'mech',
        id: 'm-twice',
        gameId: null,
        storeState: useUnits.getState(),
        defaults: {},
        blocked: false
      })
    )
    const removed: LogChange = {
      ...change('c-off'),
      fields: [{ field: 'systems', before: ['red-laser'], after: [] }]
    }
    const systems = () => useUnits.getState().get('mech', 'm-twice')?.systems
    const press = () => result.current.reverse(removed, { done: 'Put back Red Laser.' } as never)
    await act(async () => void (await Promise.all([press(), press()])))
    expect(systems()).toEqual(['red-laser'])
    await act(async () => {
      result.current.redoLast()
      await new Promise(settle => setTimeout(settle, 0))
    })
    expect(systems()).toEqual([])
    await act(async () => press())
    expect(systems()).toEqual(['red-laser'])
  })
})

describe('Undo with another write of the sheet still out', () => {
  test('reads the list that write leaves: what it took off stays off', async () => {
    const { act, renderHook } = await import('@testing-library/react')
    const { useSheetUndo } = await import('../sheetUndo.model')
    const { pilotFixture } = await import('../../../components/__tests__/fixtures')
    const { update, adopt } = useUnits.getState()
    await adopt('pilot', pilotFixture({ id: 'p-out', equipment: ['a', 'b'] }))
    const { result } = renderHook(() =>
      useSheetUndo({
        kind: 'pilot',
        id: 'p-out',
        gameId: null,
        storeState: useUnits.getState(),
        defaults: {},
        blocked: false
      })
    )
    const added: LogChange = {
      ...change('c-b'),
      fields: [{ field: 'equipment', before: ['a'], after: ['a', 'b'] }]
    }
    await act(async () => {
      const off = update('pilot', 'p-out', { equipment: ['b'] }, LIVE_SHEET_MANUAL)
      await result.current.reverse(added, { done: 'Removed B.' } as never)
      await off
    })
    expect(useUnits.getState().get('pilot', 'p-out')?.equipment).toEqual([])
  })
})

describe('Undo of a craft (r7 D6)', () => {
  test("the mech sheet's Undo gives the Scrap the craft spent back too", async () => {
    const { act, renderHook } = await import('@testing-library/react')
    const { useSheetUndo } = await import('../sheetUndo.model')
    const { crawlerFixture } = await import('../../../components/__tests__/fixtures')
    const units = useUnits.getState()
    await units.adopt('mech', mechFixture({ id: 'm-craft', systems: [] }))
    await units.adopt('crawler', crawlerFixture({ id: 'c-craft', scrapPool: { tl1: 3 } }))
    // The craft: the Scrap and the system in one transfer, as Downtime writes it.
    const ids: string[] = []
    const send = globalThis.crypto.randomUUID.bind(globalThis.crypto)
    globalThis.crypto.randomUUID = (() => {
      const made = send()
      ids.push(made)
      return made
    }) as typeof globalThis.crypto.randomUUID
    try {
      await units.transfer(
        {
          updates: [
            { type: 'crawler', id: 'c-craft', patch: { scrapPool: { tl1: 1 } } },
            { type: 'mech', id: 'm-craft', patch: { systems: ['armour-plating'] } }
          ]
        },
        PLAY_TXN
      )
    } finally {
      globalThis.crypto.randomUUID = send as typeof globalThis.crypto.randomUUID
    }
    expect(useUnits.getState().get('crawler', 'c-craft')?.scrapPool).toEqual({ tl1: 1 })
    const { result } = renderHook(() =>
      useSheetUndo({
        kind: 'mech',
        id: 'm-craft',
        gameId: null,
        storeState: useUnits.getState(),
        defaults: {},
        blocked: false
      })
    )
    // The mech's half as its log reads it: the op the mech's write made.
    const made = ids.filter(each => lastUndoableHere([change(each)]) !== undefined)
    const crafted = (id: string): LogChange => ({
      ...change(id),
      kind: 'transaction',
      fields: [{ field: 'systems', before: [], after: ['armour-plating'] }]
    })
    // The mech's op is the second the transfer made (after the crawler's).
    await act(async () => {
      await result.current.reverse(crafted(made[1] ?? ''), { done: 'Removed.' } as never)
    })
    expect(useUnits.getState().get('mech', 'm-craft')?.systems).toEqual([])
    expect(useUnits.getState().get('crawler', 'c-craft')?.scrapPool).toEqual({ tl1: 3 })
    // Redo puts both halves back.
    await act(async () => {
      result.current.redoLast()
    })
    await new Promise(settle => setTimeout(settle, 0))
    expect(useUnits.getState().get('mech', 'm-craft')?.systems).toEqual(['armour-plating'])
    expect(useUnits.getState().get('crawler', 'c-craft')?.scrapPool).toEqual({ tl1: 1 })
    // Undone again, and the crawler's Scrap moves on its own sheet: no Redo over it.
    await act(async () => {
      await result.current.reverse(crafted(made[1] ?? ''), { done: 'Removed.' } as never)
      await units.update('crawler', 'c-craft', { scrapPool: { tl1: 9 } }, LIVE_SHEET_MANUAL)
      result.current.redoLast()
    })
    await new Promise(settle => setTimeout(settle, 0))
    expect(useUnits.getState().get('mech', 'm-craft')?.systems).toEqual([])
    expect(useUnits.getState().get('crawler', 'c-craft')?.scrapPool).toEqual({ tl1: 9 })
  })
})

describe("a toast's Undo is a step of the sheet's history (r8 E1)", () => {
  test('the menu then offers Redo, and its Undo goes on to the change before', async () => {
    const { act, renderHook } = await import('@testing-library/react')
    const { toast } = await import('../../../components/index')
    const { useSheetUndo } = await import('../sheetUndo.model')
    const { changeUndoToast } = await import('../../../lib/changeUndoToast')
    const { acceptingRooms, roomAnswer, roomOps } = await import('../../../../test/roomsStub')
    acceptingRooms()
    // The room's log from the ops it took, newest first, one row a field.
    roomAnswer.act = async (name, args) => {
      if (name !== 'changeLog.forEntity') return undefined
      const { entityId } = args as { entityId: string }
      return roomOps
        .flatMap(({ ops }) => ops)
        .filter(op => op.unitId === entityId)
        .reverse()
        .flatMap(op =>
          Object.entries(op.patch as Record<string, unknown>).map(([field, after]) => ({
            _id: `${op.id}:${field}`,
            ts: op.at,
            kind: op.kind,
            field,
            before: null,
            after,
            source: op.source,
            state: 'applied'
          }))
        )
    }
    try {
      const units = useUnits.getState()
      await units.adopt('mech', mechFixture({ id: 'm-toast', currentSP: 10, currentHeat: 0 }))
      const { result, unmount } = renderHook(() =>
        useSheetUndo({
          kind: 'mech',
          id: 'm-toast',
          gameId: null,
          storeState: useUnits.getState(),
          defaults: { currentSP: 10, currentHeat: 0 },
          blocked: false
        })
      )
      // SP −4, then Heat +2, each said in a toast as the sheet says it.
      await act(async () => {
        await units.update('mech', 'm-toast', { currentSP: 6 }, LIVE_SHEET_MANUAL)
        await units.update('mech', 'm-toast', { currentHeat: 2 }, LIVE_SHEET_MANUAL)
      })
      const undone: number[] = []
      changeUndoToast({
        id: 'mech:m-toast:currentHeat',
        label: 'Heat',
        from: 0,
        to: 2,
        undo: value => undone.push(value),
        sheet: { id: 'm-toast', field: 'currentHeat' }
      })
      const line = toast.getToasts().find(each => each.id === 'mech:m-toast:currentHeat') as {
        action?: { onClick: (e: never) => void }
      }
      await act(async () => {
        line.action?.onClick(undefined as never)
        await new Promise(settle => setTimeout(settle, 0))
      })
      // The history took it back: no second write of its own, Heat at 0, Redo in reach.
      expect(undone).toEqual([])
      // (The stand-in log keeps no before: an absent Heat is 0, an absent SP full.)
      expect(useUnits.getState().get('mech', 'm-toast')?.currentHeat ?? 0).toBe(0)
      expect(result.current.redoNext).not.toBeNull()
      // The menu's Undo goes on to SP, never back to the Heat.
      await act(async () => {
        await result.current.undoLast()
      })
      const mech = useUnits.getState().get('mech', 'm-toast')
      expect(mech?.currentHeat ?? 0).toBe(0)
      expect(mech?.currentSP ?? 10).toBe(10)
      unmount()
      toast.dismiss()
    } finally {
      acceptingRooms()
    }
  })

  test('with no sheet holding the history, the toast writes its value back', async () => {
    const { changeUndoToast } = await import('../../../lib/changeUndoToast')
    const { toast } = await import('../../../components/index')
    const undone: number[] = []
    changeUndoToast({
      id: 'mech:nobody:currentHeat',
      label: 'Heat',
      from: 0,
      to: 2,
      undo: value => undone.push(value),
      sheet: { id: 'nobody', field: 'currentHeat' }
    })
    const line = toast.getToasts().find(each => each.id === 'mech:nobody:currentHeat') as {
      action?: { onClick: (e: never) => void }
    }
    line.action?.onClick(undefined as never)
    expect(undone).toEqual([0])
    toast.dismiss()
  })
})

describe('changeForMarks (r8 E1)', () => {
  test("takes the toast's change only while it is the newest on that field", async () => {
    const { changeForMarks } = await import('../sheetUndo.model')
    const units = useUnits.getState()
    await units.adopt('mech', mechFixture({ id: 'm-marks', currentHeat: 0 }))
    const ids: string[] = []
    const send = globalThis.crypto.randomUUID.bind(globalThis.crypto)
    globalThis.crypto.randomUUID = (() => {
      const made = send()
      ids.push(made)
      return made
    }) as typeof globalThis.crypto.randomUUID
    try {
      await units.update('mech', 'm-marks', { currentHeat: 2 }, LIVE_SHEET_MANUAL)
    } finally {
      globalThis.crypto.randomUUID = send as typeof globalThis.crypto.randomUUID
    }
    const mine = ids.find(each => lastUndoableHere([change(each)]) !== undefined) ?? ''
    const heat: LogChange = {
      ...change(mine),
      fields: [{ field: 'currentHeat', before: 0, after: 2 }]
    }
    expect(changeForMarks([heat], [{ field: 'currentHeat', to: 2 }])?.id).toBe(mine)
    // The log says another value: it has not caught up, so the toast writes its own.
    expect(changeForMarks([heat], [{ field: 'currentHeat', to: 3 }])).toBeUndefined()
    // Taken back already: nothing to step.
    expect(
      changeForMarks([heat], [{ field: 'currentHeat', to: 2 }], new Set([mine]))
    ).toBeUndefined()
  })
})

describe('a Fit whose part is gone', () => {
  test('is said once: the next Ctrl+Z goes on to the change before it', async () => {
    const { act, renderHook } = await import('@testing-library/react')
    const { useSheetUndo } = await import('../sheetUndo.model')
    const { partLot } = await import('../../../lib/cargo/partLots')
    const { acceptingRooms, roomAnswer, roomOps } = await import('../../../../test/roomsStub')
    acceptingRooms()
    const lot = partLot({ kind: 'system', slug: 'red-laser' })
    if (lot === null) throw new Error('no Red Laser')
    const start = mechFixture({ id: 'm-gone', systems: [], currentSP: 10, cargoLots: [lot] })
    const before: Record<string, unknown> = { currentSP: 10, systems: [], cargoLots: [lot] }
    roomAnswer.act = async name =>
      name !== 'changeLog.forEntity'
        ? undefined
        : roomOps
            .flatMap(({ ops }) => ops)
            .filter(op => op.unitId === 'm-gone')
            .reverse()
            .flatMap(op =>
              Object.entries(op.patch as Record<string, unknown>)
                .filter(([field]) => field in before)
                .map(([field, after]) => ({
                  _id: `${op.id}:${field}`,
                  ts: op.at,
                  kind: op.kind,
                  field,
                  before: before[field],
                  after,
                  source: op.source,
                  state: 'applied'
                }))
            )
    try {
      const units = useUnits.getState()
      await units.adopt('mech', start)
      const { result, unmount } = renderHook(() =>
        useSheetUndo({
          kind: 'mech',
          id: 'm-gone',
          gameId: null,
          storeState: useUnits.getState(),
          defaults: {},
          blocked: false
        })
      )
      const fit = { systems: ['red-laser'], cargoLots: [] }
      await act(
        async () => void (await units.update('mech', 'm-gone', { currentSP: 6 }, LIVE_SHEET_MANUAL))
      )
      await act(async () => void (await units.update('mech', 'm-gone', fit, LIVE_SHEET_MANUAL)))
      // Marked Destroyed on another screen, whose change is not this tab's.
      const sent = roomOps.length
      const destroyed = { systemConditions: { 'red-laser': 'destroyed' as const } }
      await act(
        async () => void (await units.update('mech', 'm-gone', destroyed, LIVE_SHEET_MANUAL))
      )
      roomOps.splice(sent)
      const press = () => act(async () => void (await result.current.undoLast()))
      await press()
      expect(useUnits.getState().get('mech', 'm-gone')).toMatchObject({ ...fit, currentSP: 6 })
      await press()
      expect(useUnits.getState().get('mech', 'm-gone')).toMatchObject({ ...fit, currentSP: 10 })
      unmount()
    } finally {
      acceptingRooms()
    }
  })
})

describe('Undo of a part stowed on the crawler', () => {
  /** A Mech's Red Laser stowed on its crawler as one change, then Undo pressed after `since`. */
  async function undoStow(
    name: string,
    since: (crawlerId: string) => Promise<unknown>,
    halved?: true
  ) {
    const { act, renderHook } = await import('@testing-library/react')
    const { useSheetUndo } = await import('../sheetUndo.model')
    const { partLot } = await import('../../../lib/cargo/partLots')
    const { acceptingRooms, roomOps } = await import('../../../../test/roomsStub')
    acceptingRooms()
    const lot = partLot({ kind: 'system', slug: 'red-laser' })
    if (lot === null) throw new Error('no Red Laser')
    const [mechId, crawlerId] = [`m-${name}`, `c-${name}`]
    const units = useUnits.getState()
    await units.adopt('mech', mechFixture({ id: mechId, systems: [], cargoLots: [lot] }))
    await units.adopt('crawler', crawlerFixture({ id: crawlerId, cargoLots: [] }))
    const updates = [
      { type: 'mech' as const, id: mechId, patch: { cargoLots: [] } },
      { type: 'crawler' as const, id: crawlerId, patch: { cargoLots: [lot] } }
    ]
    await units.transfer({ updates }, LIVE_SHEET_MANUAL)
    const op = roomOps.flatMap(({ ops }) => ops).findLast(each => each.unitId === mechId)
    if (op === undefined) throw new Error('nothing sent')
    await since(crawlerId)
    const { result, unmount } = renderHook(() =>
      useSheetUndo({
        kind: 'mech',
        id: mechId,
        gameId: null,
        storeState: useUnits.getState(),
        defaults: {},
        blocked: false
      })
    )
    const stow: LogChange = {
      ...change(op.id),
      ...(halved && { halved }),
      fields: [{ field: 'cargoLots', before: [lot], after: [] }]
    }
    await act(
      async () => void (await result.current.reverse(stow, { label: '', done: '', was: '' }))
    )
    unmount()
    const lotsOf = (type: 'mech' | 'crawler', id: string) =>
      useUnits.getState().get(type, id)?.cargoLots?.length
    const damaged = useUnits.getState().get('mech', mechId)?.cargoLots?.[0]?.part?.damaged
    return {
      mech: lotsOf('mech', mechId),
      crawler: lotsOf('crawler', crawlerId),
      ...(damaged !== undefined && { damaged })
    }
  }

  test('brings it back', async () => {
    expect(await undoStow('back', async () => {})).toEqual({ mech: 1, crawler: 0 })
  })

  test('brings it back as it is there now, not as it was stowed', async () => {
    const marked = async (id: string) => {
      const [lot] = useUnits.getState().get('crawler', id)?.cargoLots ?? []
      if (!lot?.part) throw new Error('no part')
      const cargoLots = [{ ...lot, part: { ...lot.part, damaged: true as const } }]
      await useUnits.getState().update('crawler', id, { cargoLots }, LIVE_SHEET_MANUAL)
    }
    expect(await undoStow('marked', marked)).toEqual({ mech: 1, crawler: 0, damaged: true })
  })

  test('is refused once it has been fitted from there: it would be two', async () => {
    const fitted = (id: string) =>
      useUnits.getState().update('crawler', id, { cargoLots: [] }, LIVE_SHEET_MANUAL)
    expect(await undoStow('fitted', fitted)).toEqual({ mech: 0, crawler: 0 })
  })

  test('is refused where the crawler has been deleted, for a part both units’ halves move', async () => {
    const deleted = (id: string) => useUnits.getState().delete('crawler', id)
    expect(await undoStow('gone', deleted, true)).toEqual({ mech: 0, crawler: undefined })
  })
})
