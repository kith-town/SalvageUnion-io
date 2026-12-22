/**
 * A pilot who learned Auto-Turret before the ability itself fielded it gets
 * the turret once the sheet or Play opens, and only once: an Undo that takes
 * it back is not answered with another.
 */

import { beforeAll, expect, test } from 'bun:test'
import { act, renderHook } from '@testing-library/react'
import type { Pilot } from 'game-domain/schemas/pilot'
import { pilotFixture } from '../../components/__tests__/fixtures'
import { hydrateStores } from '../../components/__tests__/hydrateStores'
import { makeEntityStoreMock } from '../../components/__tests__/mockEntityStore'
import { inPartnerTurn } from '../partnerTurn'
import { useMissingPartners } from '../useMissingPartners'

beforeAll(async () => {
  await hydrateStores()
})

test('fields what the pilot lacks once, and leaves an Undo of it standing', async () => {
  const patches: Partial<Pilot>[] = []
  let pilot = pilotFixture({ id: 'mp-pilot', abilities: ['auto-turret'] })
  const store = makeEntityStoreMock({
    get: () => pilot,
    update: async (_type, _id, patch) => {
      patches.push(patch as Partial<Pilot>)
      return null
    }
  })
  const { rerender } = renderHook(
    ({ writes }: { writes: boolean }) => useMissingPartners(pilot, store, writes),
    { initialProps: { writes: false } }
  )
  expect(patches).toEqual([])
  await act(async () => rerender({ writes: true }))
  expect(patches).toHaveLength(1)
  expect(patches[0]?.partners?.map(p => p.hostRef)).toEqual(['auto-turret'])
  // The Undo: the pilot as it was, a new record.
  pilot = { ...pilot, partners: [] }
  await act(async () => rerender({ writes: true }))
  expect(patches).toHaveLength(1)
})

test('a refused write is tried again when the pilot next changes', async () => {
  let tries = 0
  let pilot = pilotFixture({ id: 'mp-refused', abilities: ['auto-turret'] })
  const store = makeEntityStoreMock({
    get: () => pilot,
    update: async () => {
      tries += 1
      if (tries === 1) throw new Error('offline')
      return null
    }
  })
  const { rerender } = renderHook(() => useMissingPartners(pilot, store, true))
  await act(async () => undefined)
  expect(tries).toBe(1)
  pilot = { ...pilot }
  await act(async () => rerender())
  expect(tries).toBe(2)
})

test('waits its turn behind a companion write, and keeps what that wrote', async () => {
  let letGo = () => {}
  let pilot = pilotFixture({ id: 'mp-turn', abilities: ['auto-turret'] })
  const store = makeEntityStoreMock({
    get: () => pilot,
    update: async (_type, _id, patch) => {
      pilot = { ...pilot, ...(patch as Partial<Pilot>) }
      return null
    }
  })
  const mecha = { id: 'm', hostRef: 'survey-drone', hostSchema: 'equipment' as const }
  const earlier = {
    ...mecha,
    name: 'Mecha',
    systems: [],
    modules: [],
    conditions: [],
    currentSP: 1
  }
  void inPartnerTurn('mp-turn', async () => {
    await new Promise<void>(done => (letGo = done))
    pilot = { ...pilot, partners: [earlier] }
  })
  renderHook(() => useMissingPartners(pilot, store, true))
  await act(async () => letGo())
  expect(pilot.partners?.map(p => p.hostRef)).toEqual(['survey-drone', 'auto-turret'])
  expect(pilot.partners?.[0]?.currentSP).toBe(1)
})
