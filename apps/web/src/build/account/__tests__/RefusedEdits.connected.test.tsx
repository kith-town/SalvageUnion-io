/**
 * The dialog over an edit made offline that could not be saved: its unit, each
 * change in the sheet's words, and the two answers. Closed, nothing is lost.
 */

import { afterEach, beforeEach, expect, spyOn, test } from 'bun:test'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { SalvageUnionReference } from 'salvageunion-reference'
import { acceptingRooms, roomAnswer, roomOps } from '../../../../test/roomsStub'
import { pilotFixture } from '../../../components/__tests__/fixtures'
import { resetPreloadForTests } from '../../../lib/useGameData'
import { resetStores } from '../../../replica/__tests__/resetStores'

const { RoomDeclined } = await import('../../../replica/roomSocket')
const { flushOutbox, forgetOutbox, refusedEdits } = await import('../../../replica/outbox')
const { resetSync, setSyncStatus } = await import('../../../replica/sync')
const { SyncContext } = await import('../../../replica/syncContext')
const { units } = await import('../../../replica/units')
const { RefusedEdits } = await import('../RefusedEdits')

beforeEach(async () => {
  resetStores()
  forgetOutbox()
  acceptingRooms()
  await units.adopt('pilot', pilotFixture({ id: 'p1', callsign: 'Rook', currentHP: 9 }))
  setSyncStatus('offline')
  await units.update('pilot', 'p1', { currentHP: 7 }, { kind: 'manual', source: 'test' })
  setSyncStatus('live')
  roomAnswer.submit = async () => {
    throw new RoomDeclined('You changed that on another screen first.')
  }
  await flushOutbox()
  acceptingRooms()
  // The room's own copy, as its snapshot brings it.
  await units.adopt('pilot', pilotFixture({ id: 'p1', callsign: 'Rook', currentHP: 8 }))
})
afterEach(() => {
  cleanup()
  resetSync()
  forgetOutbox()
  acceptingRooms()
})

const press = (button: HTMLElement) =>
  act(async () => {
    fireEvent.click(button)
    await Bun.sleep(5)
  })

let view: ReturnType<typeof render>

const at = (status: 'live' | 'offline') => (
  <SyncContext.Provider
    value={{ status, canWrite: status === 'live', canEditOwn: true, outdated: false }}
  >
    <RefusedEdits />
  </SyncContext.Provider>
)

const show = async () => {
  view = render(at('live'))
  return screen.findByRole('dialog', { name: 'Changes not saved' })
}

test('names the character, the field, both values and why', async () => {
  const dialog = await show()
  expect(dialog.textContent).toContain('Rook')
  expect(dialog.textContent).toContain('Current HP: 8 to 7')
  expect(dialog.textContent).toContain('Not saved: You changed that on another screen first.')
})

test('Apply again puts the change on the sheet', async () => {
  await show()
  await press(screen.getByRole('button', { name: 'Apply again: Rook' }))
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(units.get('pilot', 'p1')?.currentHP).toBe(7)
  expect(roomOps).toHaveLength(1)
})

test('Discard leaves the sheet as it is', async () => {
  await show()
  await press(screen.getByRole('button', { name: 'Discard: Rook' }))
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(units.get('pilot', 'p1')?.currentHP).toBe(8)
  expect(refusedEdits()).toEqual([])
})

test('closed, the change is still kept', async () => {
  await show()
  await press(screen.getByRole('button', { name: /close/i }))
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(refusedEdits()).toHaveLength(1)
})

test('closed, it stays closed when the connection drops and comes back', async () => {
  await show()
  await press(screen.getByRole('button', { name: /close/i }))
  view.rerender(at('offline'))
  await act(async () => {
    view.rerender(at('live'))
    await Bun.sleep(5)
  })
  expect(screen.queryByRole('dialog')).toBeNull()
})

test("with the book's data not loaded, it still opens, with the fields' names", async () => {
  resetPreloadForTests()
  const loaded = spyOn(SalvageUnionReference, 'isLoaded').mockReturnValue(false)
  const preload = spyOn(SalvageUnionReference, 'preload').mockRejectedValue(new Error('offline'))
  try {
    const dialog = await show()
    expect([...dialog.querySelectorAll('li')].map(line => line.textContent)).toEqual(['Current HP'])
    await press(screen.getByRole('button', { name: 'Apply again: Rook' }))
    expect(units.get('pilot', 'p1')?.currentHP).toBe(7)
  } finally {
    loaded.mockRestore()
    preload.mockRestore()
    resetPreloadForTests()
  }
})
