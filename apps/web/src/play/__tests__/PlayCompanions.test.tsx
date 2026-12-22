/**
 * A companion in Play (play.md §4, §18): its SP, EP and Heat step while its
 * host is live, each press one write of the host's `partners`, and two quick
 * presses both land though the second is made before the first has.
 */

import { beforeAll, describe, expect, test } from 'bun:test'
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import type { Pilot } from 'game-domain/schemas/pilot'
import { pilotFixture } from '../../components/__tests__/fixtures'
import { hydrateStores } from '../../components/__tests__/hydrateStores'
import { makeEntityStoreMock } from '../../components/__tests__/mockEntityStore'
import type { PlayAction } from '../../lib/rules/actionList'
import { payActivation } from '../deckActivation.model'
import { PlayCompanions } from '../PlayCompanions'

beforeAll(async () => {
  await hydrateStores()
})

const pilot = pilotFixture({
  id: 'c-pilot',
  name: 'Bonesaw',
  abilities: ['auto-turret'],
  partners: [
    {
      id: 'pt-turret',
      hostRef: 'auto-turret',
      hostSchema: 'equipment',
      name: 'Rex',
      systems: [],
      modules: [],
      conditions: [],
      currentSP: 3,
      currentHeat: 0
    }
  ]
})
const HOST = { kind: 'pilot', id: pilot.id, name: 'Bonesaw' } as const

/** A store whose writes land a moment later, as the synced one's do. */
function slowStore() {
  let record: Pilot = pilot
  let writes = 0
  const store = makeEntityStoreMock({
    get: () => record,
    update: async (_type, _id, patch) => {
      writes += 1
      await Promise.resolve()
      record = { ...record, ...(patch as Partial<Pilot>) }
      return record
    }
  })
  return { store, companion: () => record.partners?.[0], writes: () => writes }
}

/** Use a companion's action that costs 1 EP and makes 1 Heat. */
function scan(store: ReturnType<typeof slowStore>['store']) {
  const companion = { id: 'pt-turret', name: 'Rex', host: HOST }
  payActivation(
    { store: store.getState(), pilot, mech: null, crawler: null },
    { key: 'k', name: 'Scan', slug: 'scan', companion } as unknown as PlayAction,
    'EP',
    { epCost: 1, heat: 1, maxUses: 0 },
    () => {}
  )
}

describe('a companion’s vitals', () => {
  test('step while its host is live, and two quick presses both land', async () => {
    const { store, companion, writes } = slowStore()
    render(<PlayCompanions host={HOST} partners={pilot.partners} live store={store} />)
    const vitals = within(screen.getByRole('region', { name: 'Rex’s vitals' }))
    await act(async () => {
      fireEvent.click(vitals.getByRole('button', { name: 'Decrease SP' }))
      fireEvent.click(vitals.getByRole('button', { name: 'Increase Heat' }))
    })
    expect(writes()).toBe(2)
    expect(companion()).toMatchObject({ currentSP: 2, currentHeat: 1 })
  })

  test('an action used while a step is on its way is paid from where the step is heading', async () => {
    const { store, companion } = slowStore()
    render(<PlayCompanions host={HOST} partners={pilot.partners} live store={store} />)
    const vitals = within(screen.getByRole('region', { name: 'Rex’s vitals' }))
    await act(async () => {
      fireEvent.click(vitals.getByRole('button', { name: 'Decrease EP' }))
      fireEvent.click(vitals.getByRole('button', { name: 'Increase Heat' }))
      scan(store)
    })
    // Two EP to start with: one stepped off, one spent; a Heat from each.
    expect(companion()).toMatchObject({ currentEP: 0, currentHeat: 2 })
  })

  test('a step pressed while an action’s payment is on its way counts from the payment', async () => {
    const { store, companion } = slowStore()
    render(<PlayCompanions host={HOST} partners={pilot.partners} live store={store} />)
    const vitals = within(screen.getByRole('region', { name: 'Rex’s vitals' }))
    await act(async () => {
      scan(store)
      fireEvent.click(vitals.getByRole('button', { name: 'Decrease EP' }))
      fireEvent.click(vitals.getByRole('button', { name: 'Increase Heat' }))
    })
    expect(companion()).toMatchObject({ currentEP: 0, currentHeat: 2 })
  })

  test('are a read-out for anyone who may not write its host', () => {
    render(<PlayCompanions host={HOST} partners={pilot.partners} live={false} />)
    const vitals = within(screen.getByRole('region', { name: 'Rex’s vitals' }))
    expect(vitals.queryAllByRole('button')).toEqual([])
  })
})
