/**
 * An edit made offline that the room does not take is kept, on the device
 * too, until the player applies it again or discards it; and two tabs offline
 * at once keep every edit of both.
 */

import { afterEach, beforeEach, describe, expect, test } from 'bun:test'
import { mergingRoom } from '../../../test/mergingRoom'
import { acceptingRooms, roomAnswer, roomOps } from '../../../test/roomsStub'
import { crawlerFixture, mechFixture, pilotFixture } from '../../components/__tests__/fixtures'
import { SESSION_KEY } from '../../lib/auth/storedSession'
import { DEFECT_REFUSAL } from '../../rooms/refusal'
import { dropFromDevice, keepOutbox, readOutbox, resetPersist } from '../persist'
import { fakeIndexedDb } from './fakeIndexedDb'

const { RoomDeclined } = await import('../roomSocket')
const outbox = await import('../outbox')
const { flushOutbox, forgetOutbox, refusedEdits, sendOp, waitingUnits } = outbox
const { applyAgain } = await import('../asideEdits')
const { loggedAs } = await import('../madeHere')
const { refusedPatch } = await import('../../build/account/refusedEdits.model')
const { resetSync, setSyncStatus } = await import('../sync')
const { units } = await import('../units')
const { resetStores } = await import('./resetStores')

const TXN = { kind: 'manual', source: 'test' } as const
let device: ReturnType<typeof fakeIndexedDb>
const realIdb = (globalThis as { indexedDB?: unknown }).indexedDB

const kept = async () =>
  ((await readOutbox<{ op: { id: string } }>()) ?? []).map(write => write.op.id).sort()
const refuse = (reason: string) => {
  roomAnswer.submit = async () => {
    throw new RoomDeclined(reason)
  }
}

beforeEach(async () => {
  resetStores()
  resetPersist()
  forgetOutbox()
  acceptingRooms()
  device = fakeIndexedDb()
  ;(globalThis as { indexedDB?: unknown }).indexedDB = device.indexedDB
  localStorage.setItem(SESSION_KEY, 'u1')
  await units.adopt('pilot', pilotFixture({ id: 'p1', callsign: 'Rook', name: 'Rook' }))
  await units.adopt('mech', mechFixture({ id: 'm1', name: 'Mule' }))
  setSyncStatus('offline')
})

afterEach(() => {
  resetSync()
  forgetOutbox()
  acceptingRooms()
  localStorage.removeItem(SESSION_KEY)
  ;(globalThis as { indexedDB?: unknown }).indexedDB = realIdb
})

describe('an edit the room does not take', () => {
  for (const reason of ['You changed that on another screen first.', DEFECT_REFUSAL]) {
    test(`is kept with why, over a reload, and not sent again: ${reason}`, async () => {
      await units.update('pilot', 'p1', { currentHP: 3, motto: 'Onward' }, TXN)
      setSyncStatus('live')
      refuse(reason)
      expect(await flushOutbox()).toEqual([reason])

      // The page reloads: memory is gone, the device is not.
      forgetOutbox()
      expect(refusedEdits()).toEqual([])
      acceptingRooms()
      expect(await flushOutbox()).toEqual([])
      expect(roomOps).toEqual([])
      expect(refusedEdits()).toMatchObject([
        { unit: 'pilot', refused: reason, op: { patch: { currentHP: 3, motto: 'Onward' } } }
      ])
    })
  }

  test('applied again, it is a new edit to the sheet as it is now, and goes once it lands', async () => {
    await units.update('pilot', 'p1', { currentHP: 3, motto: 'Onward' }, TXN)
    setSyncStatus('live')
    refuse('Changed first')
    await flushOutbox()
    const [edit] = refusedEdits()
    if (edit === undefined) throw new Error('nothing was kept')
    await units.adopt('pilot', pilotFixture({ id: 'p1', callsign: 'Rook', currentHP: 9 }))

    await expect(applyAgain(edit, refusedPatch)).rejects.toThrow('Changed first')
    expect(refusedEdits()).toHaveLength(1)

    acceptingRooms()
    await applyAgain(edit, refusedPatch)
    const [sent] = roomOps.flatMap(({ ops }) => ops)
    expect(sent?.patch).toMatchObject({ currentHP: 3, motto: 'Onward' })
    expect(sent?.id).not.toBe(edit.op.id)
    expect(units.get('pilot', 'p1')?.currentHP).toBe(3)
    expect(refusedEdits()).toEqual([])
    // What the old one was made for is known by the new.
    expect(loggedAs(edit.op.id)).toBe(roomOps.at(-1)?.ops[0]?.id ?? '')
    expect(await kept()).toEqual([])
  })

  test("applied again, it keeps another screen's change to the same field", async () => {
    const now = pilotFixture({ id: 'p1', callsign: 'Rook' })
    await units.adopt('pilot', { ...now, equipmentUses: { a: 3, b: 3 }, abilities: ['x', 'y'] })
    await units.update('pilot', 'p1', { equipmentUses: { a: 2, b: 3 } }, TXN)
    // A second edit folds in, and the first's start is still the start.
    await units.update('pilot', 'p1', { equipmentUses: { a: 1, b: 3 }, abilities: ['x'] }, TXN)
    setSyncStatus('live')
    refuse('Changed first')
    await flushOutbox()
    forgetOutbox()
    await flushOutbox()
    const [edit] = refusedEdits()
    if (edit === undefined) throw new Error('nothing was kept')
    await units.adopt('pilot', {
      ...now,
      equipmentUses: { a: 3, b: 0 },
      abilities: ['x', 'y', 'z']
    })

    acceptingRooms()
    await applyAgain(edit, refusedPatch)
    expect(units.get('pilot', 'p1')).toMatchObject({
      equipmentUses: { a: 1, b: 0 },
      abilities: ['x', 'z']
    })
  })

  test('is not named as waiting, goes with a sign-out, and stays for a lapsed sign-in', async () => {
    await units.update('pilot', 'p1', { motto: 'Onward' }, TXN)
    setSyncStatus('live')
    refuse('Changed first')
    await flushOutbox()
    expect(await waitingUnits()).toEqual([])

    forgetOutbox()
    await dropFromDevice({ keepWaiting: true })
    expect(await kept()).toHaveLength(1)
    await dropFromDevice()
    expect(await kept()).toEqual([])
  })
})

describe('two tabs offline', () => {
  /** A second tab's outbox: its own memory over the same device. */
  const otherTab = async (): Promise<typeof outbox> => {
    const path = '../outbox?another-tab'
    return (await import(path)) as typeof outbox
  }
  const op = (id: string, unitId: string, patch: object = { name: id }) => ({
    id,
    unitId,
    baseSeq: 0,
    at: 1,
    ...TXN,
    patch: { ...patch }
  })

  test('each keeps its own edits, and the one left open sends both', async () => {
    const other = await otherTab()
    other.forgetOutbox()
    // Both have read the device's outbox before either edits.
    await waitingUnits()
    await other.waitingUnits()
    await sendOp('pilot', null, op('here', 'p1'))
    await other.sendOp('mech', null, op('there', 'm1'))
    expect(await kept()).toEqual(['here', 'there'])

    setSyncStatus('live')
    await other.flushOutbox()
    expect(roomOps.flatMap(({ ops }) => ops.map(each => each.id)).sort()).toEqual(['here', 'there'])
    expect(await kept()).toEqual([])
  })

  test('a second edit to one sheet never hides behind an id the other tab may send first', async () => {
    const other = await otherTab()
    other.forgetOutbox()
    await sendOp('pilot', null, op('first', 'p1'))
    // The other tab loads, and holds the first edit as it was.
    await other.waitingUnits()
    await sendOp('pilot', null, op('second', 'p1', { motto: 'Onward' }))
    expect(await kept()).toEqual(['second'])

    setSyncStatus('live')
    await other.flushOutbox()
    await flushOutbox()
    const sent = roomOps.flatMap(({ ops }) => ops)
    expect(sent.find(each => each.id === 'second')?.patch).toEqual({
      name: 'first',
      motto: 'Onward'
    })
  })
  test('one the other tab sent or folded is not sent from here', async () => {
    const other = await otherTab()
    other.forgetOutbox()
    await sendOp('pilot', null, op('sent', 'p1'))
    await sendOp('mech', null, op('folded', 'm1'))
    await other.waitingUnits()
    await other.sendOp('mech', null, op('later', 'm1', { chassisId: 'x' }))
    expect(await kept()).toEqual(['later', 'sent'])
    await other.dropAside('sent')

    setSyncStatus('live')
    await flushOutbox()
    expect(roomOps.flatMap(({ ops }) => ops.map(each => each.id))).toEqual(['later'])
  })

  test('one the other tab moved on past an edit it landed goes from here as it moved it', async () => {
    await sendOp('pilot', null, op('second', 'p1'))
    const [held] = (await readOutbox<{ made: number; op: object }>()) ?? []
    if (held === undefined) throw new Error('nothing was kept')
    const write = { ...held, op: { ...held.op, baseSeq: 4 } }
    await keepOutbox([{ id: 'second', made: held.made, write }])

    setSyncStatus('live')
    await flushOutbox()
    expect(roomOps.flatMap(({ ops }) => ops)).toMatchObject([{ id: 'second', baseSeq: 4 }])
  })

  test('one refused in the other tab is not sent here, and once answered there is not made again', async () => {
    const other = await otherTab()
    other.forgetOutbox()
    await sendOp('pilot', null, op('here', 'p1', { motto: 'Onward' }))
    setSyncStatus('live')
    refuse('Changed first')
    await other.flushOutbox()

    acceptingRooms()
    expect(await flushOutbox()).toEqual([])
    expect(roomOps).toEqual([])
    const [edit] = refusedEdits()
    if (edit === undefined) throw new Error('not offered here')
    await other.dropAside('here')
    await applyAgain(edit, refusedPatch)
    expect(roomOps).toEqual([])
    expect(refusedEdits()).toEqual([])
  })

  test('one the device could not keep stays, and so does all when it cannot be read', async () => {
    await sendOp('pilot', null, op('held', 'p1'))
    device.state.refuse = 'transaction'
    await sendOp('mech', null, op('unkept', 'm1'))
    expect(await waitingUnits()).toHaveLength(2)
    device.state.refuse = null
    expect(await waitingUnits()).toHaveLength(2)
  })
})

test('a crawler’s edit never reaches the device, for no later page to send', async () => {
  setSyncStatus('live')
  const room = mergingRoom('crawler', crawlerFixture({ id: 'c1', currentSP: 20 }))
  room.theirs({ currentSP: 18, name: 'Haven' })
  const onDevice: unknown[] = []
  const { submit } = roomAnswer
  roomAnswer.submit = async (...args) => {
    const waits = (await readOutbox<{ refused?: string }>())?.filter(w => w.refused === undefined)
    onDevice.push(waits?.length)
    return submit?.(...args)
  }
  await units
    .update('crawler', 'c1', { currentSP: 15, description: 'Here' }, TXN)
    .catch(() => undefined)
  // First by itself, then merged with the other screen's.
  expect(onDevice.length).toBeGreaterThan(1)
  expect(onDevice.every(held => held === 0)).toBe(true)
  // The value both changed is the player's to settle, so that is kept.
  expect(await kept()).toHaveLength(1)
  expect(await waitingUnits()).toEqual([])
})
