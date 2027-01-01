/**
 * One value changed here and on another screen: the rest of the edit goes, the
 * kit's dialog asks about that value in the sheet's words, and each answer
 * leaves the sheet as the player said.
 */

import { afterEach, beforeEach, expect, test } from 'bun:test'
import { act, cleanup, render, waitFor } from '@testing-library/react'
import { mergingRoom } from '../../../../test/mergingRoom'
import { acceptingRooms, roomAnswer } from '../../../../test/roomsStub'
import { crawlerFixture, mechFixture, pilotFixture } from '../../../components/__tests__/fixtures'
import { resetStores } from '../../../replica/__tests__/resetStores'

const { flushOutbox, forgetOutbox, openQuestions, refusedEdits, sendTransfer, waitingUnits } =
  await import('../../../replica/outbox')
const { resetSync, setSyncStatus, WritesBlockedOffline } = await import('../../../replica/sync')
const { SyncContext } = await import('../../../replica/syncContext')
const { units } = await import('../../../replica/units')
const { WhichToKeep } = await import('../WhichToKeep')

const TXN = { kind: 'manual', source: 'test' } as const

type Dialog = HTMLElement & { heading: string; message: string; mine: string; theirs: string }
const dialog = () => document.querySelector<Dialog>('st-save-ask')
const live = { status: 'live', canWrite: true, canEditOwn: true, outdated: false } as const

const show = async () => {
  render(
    <SyncContext.Provider value={live}>
      <WhichToKeep />
    </SyncContext.Provider>
  )
  await waitFor(() => expect(dialog()).not.toBeNull(), { timeout: 3000 })
  const { heading, message, mine, theirs } = dialog() as Dialog
  return { heading, message, mine, theirs }
}
const keep = (which: 'mine' | 'theirs') =>
  act(async () => {
    dialog()?.dispatchEvent(new CustomEvent('st-keep', { detail: { keep: which } }))
    await Bun.sleep(5)
  })

beforeEach(() => {
  resetStores()
  forgetOutbox()
  acceptingRooms()
  setSyncStatus('live')
})
afterEach(() => {
  cleanup()
  resetSync()
  forgetOutbox()
  acceptingRooms()
})

const pilotTwice = async () => {
  const room = mergingRoom('pilot', pilotFixture({ id: 'p1', callsign: 'Rook', currentHP: 9 }))
  setSyncStatus('offline')
  await units.update('pilot', 'p1', { currentHP: 7, motto: 'Onward' }, TXN)
  room.theirs({ currentHP: 8 })
  setSyncStatus('live')
  await flushOutbox()
  return room
}

test('asks in the sheet’s words, the rest of the edit saved', async () => {
  const room = await pilotTwice()
  expect(room.body()).toMatchObject({ currentHP: 8, motto: 'Onward' })
  expect(units.get('pilot', 'p1')).toMatchObject({ currentHP: 8, motto: 'Onward' })
  expect(await show()).toEqual({
    heading: 'HP changed in two places',
    message: 'Rook was changed here and somewhere else. Which should it keep?',
    mine: '7',
    theirs: '8'
  })
})

test('this device’s goes up as a new edit', async () => {
  const room = await pilotTwice()
  await show()
  await keep('mine')
  expect(room.body()).toMatchObject({ currentHP: 7, motto: 'Onward' })
  expect(openQuestions()).toEqual([])
  expect(dialog()).toBeNull()
})

test('the account’s stands', async () => {
  const room = await pilotTwice()
  await show()
  await keep('theirs')
  expect(room.body()).toMatchObject({ currentHP: 8 })
  expect(openQuestions()).toEqual([])
  expect(dialog()).toBeNull()
})

test('an answer that did not go is asked for again', async () => {
  await pilotTwice()
  await show()
  const { submit } = roomAnswer
  roomAnswer.submit = async () => {
    throw new Error('Connection lost')
  }
  await keep('mine')
  expect(openQuestions()).toHaveLength(1)
  expect(dialog()).not.toBeNull()
  roomAnswer.submit = submit
  await keep('mine')
  expect(units.get('pilot', 'p1')?.currentHP).toBe(7)
  expect(dialog()).toBeNull()
})

test('changed again on the sheet, there is nothing left to ask', async () => {
  const room = await pilotTwice()
  await show()
  await act(async () => {
    await units.update('pilot', 'p1', { currentHP: 5 }, TXN)
  })
  expect(room.body()).toMatchObject({ currentHP: 5 })
  expect(dialog()).toBeNull()
})

test('an edit made online on an older copy is merged and asked about the same', async () => {
  const room = mergingRoom('pilot', pilotFixture({ id: 'p1', callsign: 'Rook', currentHP: 9 }))
  room.theirs({ currentHP: 8 })
  await units.update('pilot', 'p1', { currentHP: 7, motto: 'Onward' }, TXN)
  expect(room.body()).toMatchObject({ currentHP: 8, motto: 'Onward' })
  expect(openQuestions()).toHaveLength(1)
  // One with nothing else in it did not land, which its author is told.
  room.theirs({ name: 'Theirs' })
  await expect(units.update('pilot', 'p1', { name: 'Mine' }, TXN)).rejects.toThrow('somewhere else')
  expect(openQuestions()).toHaveLength(2)
})

test('a mark on one System of two is asked about by its own name', async () => {
  const mech = mechFixture({ id: 'm1', name: 'Mule', systems: ['red-laser', 'red-laser'] })
  const room = mergingRoom('mech', { ...mech, systemConditions: {} })
  setSyncStatus('offline')
  await units.update('mech', 'm1', { systemConditions: { 'red-laser#2': 'damaged' } }, TXN)
  // As the snapshot brings it once the page is back.
  room.theirs({ systemConditions: { 'red-laser#2': 'destroyed' } }, true)
  setSyncStatus('live')
  await flushOutbox()
  expect(await show()).toEqual({
    heading: 'Systems, Red Laser #2 changed in two places',
    message: 'Mule was changed here and somewhere else. Which should it keep?',
    mine: 'Damaged',
    theirs: 'Destroyed'
  })
  await keep('mine')
  expect(room.body().systemConditions).toEqual({ 'red-laser#2': 'damaged' })
})

test('a crawler, written only online, is merged and asked about too', async () => {
  const room = mergingRoom('crawler', crawlerFixture({ id: 'c1', name: 'Haven', currentSP: 20 }))
  room.theirs({ currentSP: 18 })
  await units.update('crawler', 'c1', { currentSP: 15, name: 'Harbor' }, TXN)
  expect(room.body()).toMatchObject({ currentSP: 18, name: 'Harbor' })
  expect(openQuestions().map(({ ask }) => ask)).toEqual([
    { path: ['currentSP'], mine: 15, theirs: 18 }
  ])
  await show()
  await keep('mine')
  expect(room.body()).toMatchObject({ currentSP: 15 })
  // With the line gone it is not kept for later: its author is told it did not go.
  roomAnswer.submit = async () => {
    setSyncStatus('offline')
    throw new WritesBlockedOffline('unanswered')
  }
  await expect(units.update('crawler', 'c1', { name: 'Lost' }, TXN)).rejects.toThrow()
  expect(await waitingUnits()).toEqual([])
})

test('a payment that met another change is not half saved, nor asked about by halves', async () => {
  const room = mergingRoom('pilot', pilotFixture({ id: 'p1', currentAP: 5, currentHP: 9 }))
  setSyncStatus('offline')
  const spend = { kind: 'transaction', source: 'play' } as const
  await units.update('pilot', 'p1', { currentAP: 2, currentHP: 10 }, spend)
  room.theirs({ currentAP: 4 })
  setSyncStatus('live')
  await flushOutbox()
  expect(room.body()).toMatchObject({ currentAP: 4, currentHP: 9 })
  expect(openQuestions()).toEqual([])
  expect(refusedEdits()).toMatchObject([{ op: { patch: { currentAP: 2, currentHP: 10 } } }])
})

test('a question another screen has answered the same way goes', async () => {
  const room = await pilotTwice()
  await show()
  act(() => room.theirs({ currentHP: 6 }, true))
  expect(dialog()).toMatchObject({ mine: '7', theirs: '6' })
  act(() => room.theirs({ currentHP: 7 }, true))
  await waitFor(() => expect(openQuestions()).toEqual([]))
  expect(dialog()).toBeNull()
})

test('two picks for one choice are asked about by name', async () => {
  const pick = (of: string) => ({ equipmentChoices: { 'custom-rig': { colour: [of] } } })
  const room = mergingRoom('pilot', pilotFixture({ id: 'p1', callsign: 'Rook', ...pick('Red') }))
  setSyncStatus('offline')
  await units.update('pilot', 'p1', pick('Blue'), TXN)
  room.theirs(pick('Green'))
  setSyncStatus('live')
  await flushOutbox()
  expect(room.body()).toMatchObject(pick('Green'))
  expect(await show()).toMatchObject({ mine: 'Blue', theirs: 'Green' })
  await keep('mine')
  expect(room.body()).toMatchObject(pick('Blue'))
})

test('a transfer that moved the value answers the question', async () => {
  const room = await pilotTwice()
  expect(openQuestions()).toHaveLength(1)
  const op = { id: 't1', unitId: 'p1', baseSeq: null, at: 2, kind: 'transaction', source: 'play' }
  await sendTransfer([
    { unit: 'pilot', gameId: null, op: { ...op, kind: 'transaction', patch: { currentHP: 3 } } }
  ])
  expect(room.body()).toMatchObject({ currentHP: 3 })
  expect(openQuestions()).toEqual([])
})

test('a pick on a part another screen took off is not put to the player', async () => {
  const pick = (of: string) => ({ itemChoices: { mount: { arm: [of] } } })
  const on = { systems: ['mount'], ...pick('Left') }
  const room = mergingRoom('mech', mechFixture({ id: 'm1', ...on }))
  setSyncStatus('offline')
  await units.update('mech', 'm1', pick('Right'), TXN)
  room.theirs({ systems: [], itemChoices: {} })
  setSyncStatus('live')
  await flushOutbox()
  expect(openQuestions()).toEqual([])
  expect(room.body()).toMatchObject({ systems: [] })
})
