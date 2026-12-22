/**
 * What signing out finds in this browser (`keptHere.model.ts`): edits the server has
 * not had and unfinished drafts are named, and all of it goes at the clear.
 */

import { afterEach, beforeEach, expect, test } from 'bun:test'
import { acceptingRooms, roomAnswer, roomOps } from '../../../../test/roomsStub'
import { pilotFixture } from '../../../components/__tests__/fixtures'
import { ACCOUNT_HINT_KEY } from '../../../lib/accountHint'
import { wizardDraftKey } from '../../../lib/wizard/wizardDraft'
import { resetStores } from '../../../replica/__tests__/resetStores'

const { keptForNobody, keptHere } = await import('../keptHere.model')
const { forgetOutbox } = await import('../../../replica/outbox')
const { resetSync, setSyncStatus } = await import('../../../replica/sync')
const { RoomDeclined, holdGames } = await import('../../../replica/roomSocket')
const { noteWrite, resetUnsaved } = await import('../../../replica/unsaved')
const { useUnits } = await import('../../../replica/units')

const unsaved = async (kept = keptHere()) =>
  (await Promise.all(kept.map(each => each.unsaved()))).flat()
const editOffline = async () => {
  await useUnits
    .getState()
    .adopt('pilot', pilotFixture({ id: 'p1', callsign: 'Rook', name: 'Rook' }))
  setSyncStatus('offline')
  await useUnits
    .getState()
    .update('pilot', 'p1', { motto: 'Onward' }, { kind: 'manual', source: 'test' })
}

beforeEach(() => {
  resetStores()
  forgetOutbox()
  resetUnsaved()
  acceptingRooms()
  localStorage.clear()
})
afterEach(() => {
  resetSync()
  forgetOutbox()
  resetUnsaved()
  localStorage.clear()
})

test('with everything saved, nothing is named', async () => {
  expect(await unsaved()).toEqual([])
})

test('an edit made offline is named by its unit, until it is sent', async () => {
  await editOffline()
  expect(await unsaved()).toEqual(['Rook'])
  setSyncStatus('live')
  for (const each of keptHere()) await each.send?.()
  expect(roomOps).toHaveLength(1)
  expect(await unsaved()).toEqual([])
})

test('a write on its way counts until it settles, and the send waits for it', async () => {
  let land = () => {}
  void noteWrite(
    new Promise<void>(resolve => {
      land = resolve
    })
  )
  expect(await unsaved()).toEqual(['a change still being saved'])
  const sent = Promise.all(keptHere().map(each => each.send?.()))
  land()
  await sent
  expect(await unsaved()).toEqual([])
})

test('unfinished drafts are named, and the clear takes them, the edits and the hint', async () => {
  await editOffline()
  localStorage.setItem(wizardDraftKey('mech'), JSON.stringify({ name: 'Scuttler' }))
  localStorage.setItem(wizardDraftKey('npc'), JSON.stringify({ name: '' }))
  localStorage.setItem(ACCOUNT_HINT_KEY, '{}')
  expect(await unsaved()).toEqual(['Rook', 'Scuttler (draft)', 'NPC (draft)'])

  for (const each of keptHere()) await each.clear()
  expect(await unsaved()).toEqual([])
  expect(localStorage.length).toBe(0)
})

test('with the account gone there is nothing to ask about', async () => {
  localStorage.setItem(wizardDraftKey('mech'), JSON.stringify({ name: 'Scuttler' }))
  expect(await unsaved(keptForNobody())).toEqual([])
  for (const each of keptForNobody()) await each.clear()
  expect(localStorage.length).toBe(0)
})

test('an edit refused on the way out is named with its reason', async () => {
  await editOffline()
  setSyncStatus('live')
  roomAnswer.submit = async () => {
    throw new RoomDeclined('Rook has changed')
  }
  const kept = keptHere()
  for (const each of kept) await each.send?.()
  expect(await unsaved(kept)).toEqual(['a change that was refused (Rook has changed)'])
})

test('the send waits for a room that is still opening', async () => {
  await editOffline()
  roomAnswer.open = false
  setSyncStatus('live')
  const sent = Promise.all(keptHere().map(each => each.send?.()))
  await Bun.sleep(5)
  expect(roomOps).toHaveLength(0)
  roomAnswer.open = true
  // Heard as a room opening is.
  holdGames([])
  await sent
  holdGames(null)
  expect(roomOps).toHaveLength(1)
  expect(await unsaved()).toEqual([])
})
