/**
 * AssignPicker against the REAL store (ADR-037).
 *
 * The two behaviours a mock `create` cannot show, because the store is what
 * implements them:
 *
 *  - **Changing is assigning again.** Picking a second crawler for a pilot
 *    replaces the first link in the same write, rather than leaving the pilot
 *    on two crawlers or refusing.
 *  - **A mech's crawler is its own.** Docking a mech touches neither its pilot
 *    link nor that pilot's crew link, and a pilot crewing a crawler does not
 *    put their mech in its bay.
 *
 * Signed-in backend with server commits stubbed (`signedInBackend.ts`), so the
 * links asserted are the ones the in-memory store holds after the write.
 */

import { afterEach, beforeEach, describe, expect, test } from 'bun:test'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import type { SoftLink } from 'game-domain/schemas/softLink'
import type { ReactElement } from 'react'
import { resetStores } from '../../../replica/__tests__/resetStores'
import { withSignedInBackend } from '../../../replica/__tests__/signedInBackend'
import { SIGNED_OUT, SyncContext } from '../../../replica/syncContext'
import { useUnits } from '../../../replica/units'
import { AssignPicker } from '../AssignPicker'

withSignedInBackend()

const GAME = { kind: 'game', gameId: 'g1' } as const

const pilotInput = {
  schemaVersion: 1 as const,
  name: 'Yara Voss',
  callsign: 'Ghost',
  classRef: 'scavenger',
  abilities: [],
  equipment: [],
  motto: '',
  keepsake: '',
  appearance: '',
  background: '',
  conditions: [],
  gameId: 'g1'
}

const mechInput = {
  schemaVersion: 1 as const,
  name: 'Iron Fist',
  chassisRef: 'iron-mongrel',
  systems: [],
  modules: [],
  cargoLots: [],
  conditions: [],
  gameId: 'g1'
}

const crawlerInput = {
  schemaVersion: 1 as const,
  name: 'Iron Tortoise',
  techLevel: 2,
  systems: [],
  gameId: 'g1'
}

beforeEach(async () => {
  resetStores()
  const store = useUnits.getState()
  await Promise.all([
    store.hydrate('pilot'),
    store.hydrate('mech'),
    store.hydrate('crawler'),
    store.hydrate('softLink')
  ])
})

afterEach(() => {
  cleanup()
  resetStores()
})

const shape = (l: SoftLink) => `${l.type}:${l.from.id}>${l.to.id}`
const live = () => useUnits.getState().softLinks.map(shape).sort()

function connected(ui: ReactElement) {
  return render(
    <SyncContext.Provider value={{ ...SIGNED_OUT, status: 'live' }}>{ui}</SyncContext.Provider>
  )
}

const tick = (ms = 0) => new Promise(resolve => setTimeout(resolve, ms))

/**
 * Confirm, and keep the whole write inside `act`.
 *
 * The write is async (the stubbed server commit, then the store update), and
 * may settle after `act`'s own flush — the store update and the dialog closing that
 * follow it would land outside `act`, which the test preload fails on. So this
 * waits, inside the scope, for the store's links to change, then one more turn
 * for the picker's own state to follow.
 */
async function confirmAndSettle(confirmName: RegExp) {
  const before = live().join()
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: confirmName }))
    for (let i = 0; i < 200 && live().join() === before; i++) await tick(5)
    await tick()
  })
  expect(screen.queryByRole('dialog')).toBeNull()
}

async function pick(trigger: RegExp, name: string, confirmName: RegExp) {
  fireEvent.click(screen.getByRole('button', { name: trigger }))
  // The dialog is a lazy chunk: its candidates draw once it has loaded.
  fireEvent.click(await screen.findByRole('radio', { name: new RegExp(name) }))
  await confirmAndSettle(confirmName)
}

describe('AssignPicker — through the store', () => {
  test('Change Crawler moves the pilot: the old link goes in the same write', async () => {
    const store = useUnits.getState()
    const pilot = await store.create('pilot', pilotInput)
    const first = await store.create('crawler', crawlerInput)
    const second = await store.create('crawler', { ...crawlerInput, name: 'Second Home' })
    await store.create('softLink', {
      from: { type: 'pilot', id: pilot.id },
      to: { type: 'crawler', id: first.id },
      type: 'pilot-to-crawler'
    })

    connected(
      <AssignPicker
        subject={{ type: 'pilot', id: pilot.id }}
        container={GAME}
        pick="crawler"
        filled
        exclude={[first.id]}
      />
    )
    await pick(/change crawler for this pilot/i, 'Second Home', /confirm crawler assignment/i)

    const expected = [`pilot-to-crawler:${pilot.id}>${second.id}`]
    expect(live()).toEqual(expected)
  })

  test('Change Mech takes the picked mech off the pilot it flew', async () => {
    const store = useUnits.getState()
    const yara = await store.create('pilot', pilotInput)
    const dag = await store.create('pilot', { ...pilotInput, name: 'Dag' })
    const fist = await store.create('mech', mechInput)
    // Dag flies the Iron Fist; Yara has none yet.
    await store.create('softLink', {
      from: { type: 'mech', id: fist.id },
      to: { type: 'pilot', id: dag.id },
      type: 'mech-to-pilot'
    })

    connected(
      <AssignPicker subject={{ type: 'pilot', id: yara.id }} container={GAME} pick="mech" />
    )
    await pick(/assign mech to pilot/i, 'Iron Fist', /confirm mech assignment/i)

    // A mech carries one pilot: it moved, and Dag is left unmounted.
    expect(live()).toEqual([`mech-to-pilot:${fist.id}>${yara.id}`])
  })

  test('a Training Bay mech follows the Campaign pilot it is given to, and takes their seat', async () => {
    const store = useUnits.getState()
    const yara = await store.create('pilot', pilotInput)
    const premade = await store.create('mech', mechInput)
    await store.create('softLink', {
      from: { type: 'mech', id: premade.id },
      to: { type: 'pilot', id: yara.id },
      type: 'mech-to-pilot'
    })
    const built = await store.create('mech', { ...mechInput, name: 'Hangar Queen', gameId: null })

    connected(
      <AssignPicker
        subject={{ type: 'mech', id: built.id }}
        container={{ kind: 'shelf' }}
        pick="pilot"
      />
    )
    await pick(/assign pilot to mech/i, 'Ghost', /confirm pilot assignment/i)

    // The mech moved into the pilot's Game, and replaced the one they flew.
    expect(useUnits.getState().mechs.find(m => m.id === built.id)?.gameId).toBe('g1')
    expect(live()).toEqual([`mech-to-pilot:${built.id}>${yara.id}`])
  })

  test('a Training Bay pilot follows the Campaign mech they are given, and says what the move clears', async () => {
    const store = useUnits.getState()
    const fist = await store.create('mech', mechInput)
    const nia = await store.create('pilot', { ...pilotInput, name: 'Nia', gameId: null })
    const home = await store.create('crawler', { ...crawlerInput, name: 'Home', gameId: null })
    await store.create('softLink', {
      from: { type: 'pilot', id: nia.id },
      to: { type: 'crawler', id: home.id },
      type: 'pilot-to-crawler'
    })

    connected(
      <AssignPicker
        subject={{ type: 'pilot', id: nia.id }}
        container={{ kind: 'shelf' }}
        pick="mech"
      />
    )
    fireEvent.click(screen.getByRole('button', { name: /assign mech to pilot/i }))
    fireEvent.click(await screen.findByRole('radio', { name: /Iron Fist/ }))
    // The move takes the pilot off their Training Bay crawler: said before the confirm.
    expect(screen.getByText(/Home/)).toBeTruthy()
    await confirmAndSettle(/confirm mech assignment/i)

    expect(useUnits.getState().pilots.find(p => p.id === nia.id)?.gameId).toBe('g1')
    expect(live()).toEqual([`mech-to-pilot:${fist.id}>${nia.id}`])
  })

  test('docking a mech leaves its pilot and its pilot’s crawler alone', async () => {
    const store = useUnits.getState()
    const pilot = await store.create('pilot', pilotInput)
    const mech = await store.create('mech', mechInput)
    const home = await store.create('crawler', crawlerInput)
    const bay = await store.create('crawler', { ...crawlerInput, name: 'Repair Bay' })
    await store.create('softLink', {
      from: { type: 'mech', id: mech.id },
      to: { type: 'pilot', id: pilot.id },
      type: 'mech-to-pilot'
    })
    await store.create('softLink', {
      from: { type: 'pilot', id: pilot.id },
      to: { type: 'crawler', id: home.id },
      type: 'pilot-to-crawler'
    })

    connected(
      <AssignPicker subject={{ type: 'mech', id: mech.id }} container={GAME} pick="crawler" />
    )
    // The pilot's crawler is offered like any other: nothing is inherited.
    fireEvent.click(screen.getByRole('button', { name: /assign crawler to mech/i }))
    expect(screen.getByRole('radio', { name: /Iron Tortoise/ })).toBeTruthy()
    fireEvent.click(screen.getByRole('radio', { name: /Repair Bay/ }))
    await confirmAndSettle(/confirm crawler assignment/i)

    expect(live()).toEqual(
      [
        `mech-to-crawler:${mech.id}>${bay.id}`,
        `mech-to-pilot:${mech.id}>${pilot.id}`,
        `pilot-to-crawler:${pilot.id}>${home.id}`
      ].sort()
    )
  })
})
