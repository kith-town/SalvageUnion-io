/**
 * What signing out finds in this browser (`keptHere.model.ts`): edits the server has
 * not had and unfinished drafts are named, and all of it goes at the clear.
 */

import { afterEach, beforeEach, expect, spyOn, test } from 'bun:test'
import { acceptingRooms, roomAnswer, roomOps } from '../../../../test/roomsStub'
import { pilotFixture } from '../../../components/__tests__/fixtures'
import { ACCOUNT_HINT_KEY } from '../../../lib/accountHint'
import { wizardDraftKey } from '../../../lib/wizard/wizardDraft'
import { resetStores } from '../../../replica/__tests__/resetStores'

const { keptForNobody, keptHere } = await import('../keptHere.model')
const { forgetOutbox } = await import('../../../replica/outbox')
const { resetSync, setSyncStatus } = await import('../../../replica/sync')
const { plansWaiting, sendPlansWaiting } = await import('../../../replica/planDesk')
const { RoomDeclined } = await import('../../../replica/roomSocket')
const { holdGames } = await import('../../../replica/myGames')
const { noteWrite, resetUnsaved } = await import('../../../replica/unsaved')
const { useUnits } = await import('../../../replica/units')

const { deletesWaiting, holdDelete } = await import('../../shelves/heldDeletes.model')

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
  expect(Object.keys(localStorage)).toEqual(['su:plans-forgotten'])
})

test('with the account gone there is nothing to ask about', async () => {
  localStorage.setItem(wizardDraftKey('mech'), JSON.stringify({ name: 'Scuttler' }))
  expect(await unsaved(keptForNobody())).toEqual([])
  for (const each of keptForNobody()) await each.clear()
  expect(Object.keys(localStorage)).toEqual(['su:plans-forgotten'])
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

test('a Campaign plan no save has landed is sent, and one that cannot be is named', async () => {
  const mine = 'su:plan-draft:me:g1#a'
  const plan = { schemaVersion: 1, notes: 'The bridge is out.', sessions: [] }
  localStorage.setItem(mine, JSON.stringify({ plan, was: [7], saveId: 's1' }))
  localStorage.setItem('su:plan-draft:someone-else:g1#b', '{}')
  const asked: unknown[] = []
  let answer: { ok: true; value: unknown } = { ok: true, value: plan }
  const fetching = spyOn(globalThis, 'fetch').mockImplementation((async (
    _url: string,
    init?: { body?: string }
  ) => {
    asked.push(JSON.parse(init?.body ?? 'null'))
    return Response.json(answer)
  }) as never)
  try {
    expect(plansWaiting('me')).toBe(1)
    await sendPlansWaiting('me')
    expect(asked).toEqual([
      { name: 'plan.set', args: { gameId: 'g1', plan, was: [7], saveId: 's1' } }
    ])
    // Another screen's was kept in its place: it is the player's to answer.
    expect(plansWaiting('me')).toBe(1)
    answer = { ok: true, value: null }
    await sendPlansWaiting('me')
    expect(plansWaiting('me')).toBe(0)
    // One nobody can read is not lost without a word.
    localStorage.setItem(mine, '{')
    await sendPlansWaiting('me')
    expect(plansWaiting('me')).toBe(1)
  } finally {
    fetching.mockRestore()
  }
  for (const each of keptHere()) await each.clear()
  expect(Object.keys(localStorage)).toEqual(['su:plans-forgotten'])
})

test('a pattern deleted a moment ago, its Undo still up, is deleted before the session ends', async () => {
  const written: string[] = []
  holdDelete(
    ['a', 'b'],
    'Deleted',
    async id => void written.push(id),
    () => 'Not deleted'
  )
  expect(await unsaved()).toHaveLength(1)
  for (const each of keptHere()) await each.send?.()
  expect(written).toEqual(['a', 'b'])
  expect(deletesWaiting()).toBe(0)
  expect(await unsaved()).toEqual([])
})

test('a pattern’s delete refused, or slow, as signing out sends it is named', async () => {
  let answer: (error: Error) => void = () => undefined
  const slow = () => new Promise<void>((_, reject) => (answer = reject))
  holdDelete(['a'], 'Deleted', slow, () => 'Not deleted')
  const sent = Promise.all(keptHere().map(each => each.send?.()))
  expect(await unsaved()).toHaveLength(1)
  answer(new Error('refused'))
  await sent
  expect(await unsaved()).toHaveLength(1)
  // Asked again with nothing held any more, it is not named for ever.
  await Promise.all(keptHere().map(each => each.send?.()))
  expect(await unsaved()).toEqual([])
})

test('sent once: signing out waits for a delete already on its way', async () => {
  let land: () => void = () => undefined
  const asked: string[] = []
  const slow = (id: string) => {
    asked.push(id)
    return new Promise<void>(resolve => (land = resolve))
  }
  holdDelete(['a'], 'Deleted', slow, () => 'Not deleted')
  void Promise.all(keptHere().map(each => each.send?.()))
  const sent = Promise.all(keptHere().map(each => each.send?.()))
  land()
  await sent
  expect(asked).toEqual(['a'])
  expect(await unsaved()).toEqual([])
})

test('with the account gone, a held delete is let go, never written', async () => {
  const written: string[] = []
  holdDelete(
    ['a'],
    'Deleted',
    async id => void written.push(id),
    () => 'Not deleted'
  )
  for (const each of keptForNobody()) await each.clear()
  await new Promise(done => setTimeout(done, 20))
  expect(written).toEqual([])
  expect(deletesWaiting()).toBe(0)
})
