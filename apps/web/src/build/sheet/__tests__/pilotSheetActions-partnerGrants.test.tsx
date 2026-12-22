/**
 * The pilot live sheet's equipment toggle IS the partner's lifecycle.
 *
 * A partner cannot outlive its grant, and no card offers to remove one on its
 * own — so unequipping the granting item is the ONLY way a pilot's drone goes
 * away, and equipping it is the only way one arrives. That makes this three-line
 * wiring the single point where a pilot partner is born or dies, which is why it
 * is pinned here rather than left to the reconciliation unit tests.
 *
 * The write must be ONE patch. Equipment and partners landing as two writes
 * would leave a window where the pilot has the drone but not the equipment that
 * justifies it (or worse, the reverse, which reads as a silently lost drone).
 */

import { describe, expect, test } from 'bun:test'
import { act, render, renderHook, screen } from '@testing-library/react'
import type { Pilot } from 'game-domain/schemas/pilot'
import { pilotFixture } from '../../../components/__tests__/fixtures'
import { makeEntityStoreMock } from '../../../components/__tests__/mockEntityStore'
import { must } from '../../../components/__tests__/must'
import { ToasterMount, toast } from '../../../components/index'
import { inPartnerTurn } from '../../../lib/partnerTurn'
import type { UnitsState } from '../../../replica/units'
import { usePilotSheetActions } from '../pilotSheetActions.model'

type Captured = { patch: Record<string, unknown> }

function setup(pilot: Pilot) {
  const captured: Captured[] = []
  const storeState = {
    ...makeEntityStoreMock({ pilots: [pilot] }).getState(),
    get: (type: string, id: string) => (type === 'pilot' && id === pilot.id ? pilot : null),
    update: async (_type: string, _id: string, patch: Record<string, unknown>) => {
      captured.push({ patch })
      return pilot
    }
  } as unknown as UnitsState

  const { result } = renderHook(() =>
    usePilotSheetActions({
      pilot,
      store: Object.assign(() => storeState, { getState: () => storeState }) as never,
      storeState
    })
  )
  return { captured, result }
}

describe('toggleEquipment — the grant is the lifecycle', () => {
  test('equipping a Survey Drone grants a live partner in the SAME write', async () => {
    const pilot = pilotFixture({ id: 'pilot-1', equipment: [] })
    const { captured, result } = setup(pilot)

    await act(async () => {
      result.current.toggleEquipment('survey-drone')
    })

    expect(captured).toHaveLength(1)
    const { patch } = must(captured[0])
    expect(patch.equipment).toEqual(['survey-drone'])
    const partners = patch.partners as { hostRef: string; hostSchema: string }[]
    expect(partners).toHaveLength(1)
    expect(must(partners[0]).hostRef).toBe('survey-drone')
    expect(must(partners[0]).hostSchema).toBe('equipment')
  })

  test('unequipping it takes the drone with it', async () => {
    const pilot = pilotFixture({
      id: 'pilot-1',
      equipment: ['survey-drone'],
      partners: [
        {
          id: 'p-custos',
          hostRef: 'survey-drone',
          hostSchema: 'equipment',
          name: 'Custos',
          systems: [],
          modules: [],
          conditions: []
        }
      ]
    })
    const { captured, result } = setup(pilot)

    await act(async () => {
      result.current.toggleEquipment('survey-drone')
    })

    const { patch } = must(captured[0])
    expect(patch.equipment).toEqual([])
    expect(patch.partners).toEqual([])
  })

  test('a drone stepped down a moment ago keeps its SP as another is granted', async () => {
    const drone = {
      id: 'p-custos',
      hostRef: 'survey-drone',
      hostSchema: 'equipment' as const,
      systems: [],
      modules: [],
      conditions: [],
      currentSP: 2
    }
    const pilot = pilotFixture({
      id: 'pilot-1',
      equipment: ['survey-drone'],
      abilities: [],
      partners: [drone]
    })
    const { captured, result } = setup(pilot)
    let landed = () => {}
    const step = inPartnerTurn(pilot.id, async () => {
      await new Promise<void>(done => (landed = done))
      pilot.partners = [{ ...drone, currentSP: 1 }]
    })

    await act(async () => {
      result.current.toggleAbility('auto-turret')
      result.current.patchPilot({ trainingPoints: 6 })
    })
    // Its write waits for the drone's.
    expect(captured).toEqual([])
    await act(async () => {
      landed()
      await step
    })

    const { patch } = must(captured[0])
    expect(patch.abilities).toEqual(['auto-turret'])
    expect(patch.partners).toMatchObject([
      { id: 'p-custos', currentSP: 1 },
      { hostRef: 'auto-turret' }
    ])
    // And the edit made after it lands after it.
    expect(must(captured[1]).patch).toEqual({ trainingPoints: 6 })
  })

  test('ordinary gear never touches partners at all', async () => {
    const pilot = pilotFixture({ id: 'pilot-1', equipment: [] })
    const { captured, result } = setup(pilot)

    await act(async () => {
      result.current.toggleEquipment('first-aid-kit')
    })

    const { patch } = must(captured[0])
    expect(patch.equipment).toEqual(['first-aid-kit'])
    // Absent, not `[]` — an unrelated toggle must not rewrite the field and
    // wipe a drone granted by something else.
    expect(patch).not.toHaveProperty('partners')
  })

  test('toggling ordinary gear leaves an existing partner alone', async () => {
    const pilot = pilotFixture({
      id: 'pilot-1',
      equipment: ['survey-drone'],
      partners: [
        {
          id: 'p-custos',
          hostRef: 'survey-drone',
          hostSchema: 'equipment',
          systems: [],
          modules: [],
          conditions: []
        }
      ]
    })
    const { captured, result } = setup(pilot)

    await act(async () => {
      result.current.toggleEquipment('rifle')
    })

    expect(must(captured[0]).patch).not.toHaveProperty('partners')
  })

  test('two pieces picked before the first is answered are both kept', async () => {
    let held = pilotFixture({ id: 'pilot-1', equipment: [] })
    const answers: (() => void)[] = []
    const storeState = {
      ...makeEntityStoreMock({ pilots: [held] }).getState(),
      get: () => held,
      // Server-first: the record changes when the write is answered.
      update: (_type: string, _id: string, patch: Partial<Pilot>) =>
        new Promise<Pilot>(resolve =>
          answers.push(() => {
            held = { ...held, ...patch }
            resolve(held)
          })
        )
    } as unknown as UnitsState
    const { result } = renderHook(() =>
      usePilotSheetActions({
        pilot: held,
        store: makeEntityStoreMock({ pilots: [held] }) as never,
        storeState
      })
    )

    act(() => {
      result.current.toggleEquipment('rifle')
      result.current.toggleEquipment('rifle')
      result.current.toggleEquipment('first-aid-kit')
    })
    await act(async () => {
      must(answers[0])()
      await new Promise(resolve => setTimeout(resolve, 0))
      must(answers[1])()
    })

    expect(answers).toHaveLength(2)
    expect(held.equipment).toEqual(['rifle', 'first-aid-kit'])
  })

  test('a double press on Remove takes the piece off once', async () => {
    let held = pilotFixture({ id: 'pilot-1', equipment: ['rifle'] })
    const answers: (() => void)[] = []
    const storeState = {
      ...makeEntityStoreMock({ pilots: [held] }).getState(),
      get: () => held,
      // Server-first: the record changes when the write is answered.
      update: (_type: string, _id: string, patch: Partial<Pilot>) =>
        new Promise<Pilot>(resolve =>
          answers.push(() => {
            held = { ...held, ...patch }
            resolve(held)
          })
        )
    } as unknown as UnitsState
    const { result } = renderHook(() =>
      usePilotSheetActions({
        pilot: held,
        store: makeEntityStoreMock({ pilots: [held] }) as never,
        storeState
      })
    )

    act(() => {
      result.current.toggleEquipment('rifle')
      result.current.toggleEquipment('rifle')
    })
    await act(async () => {
      must(answers[0])()
    })

    expect(answers).toHaveLength(1)
    expect(held.equipment).toEqual([])
  })

  test('the actions surface offers no partner removal of its own', () => {
    const pilot = pilotFixture({ id: 'pilot-1', equipment: [] })
    const { result } = setup(pilot)
    expect(result.current).not.toHaveProperty('removePartner')
  })
})

describe('toggleAbility — an ability can bring gear that takes slots', () => {
  test('learning Auto-Turret with a full inventory says it is over', async () => {
    const pilot = pilotFixture({
      id: 'pilot-1',
      abilities: [],
      genericInventory: Array.from({ length: 6 }, (_, i) => ({
        id: `g${i}`,
        name: `Thing ${i}`,
        slotCost: 1
      }))
    })
    const { result } = setup(pilot)
    render(<ToasterMount />)
    await act(async () => {
      result.current.toggleAbility('auto-turret')
    })
    expect(await screen.findByText(/Inventory slots 8\/6, 2 over/)).toBeTruthy()
    act(() => void toast.dismiss())
  })

  test('so does a carried thing of the table’s own', async () => {
    const pilot = pilotFixture({ id: 'pilot-1' })
    const { result } = setup(pilot)
    render(<ToasterMount />)
    await act(async () => {
      result.current.handleGenericInventoryChange([{ id: 'g', name: 'Crate', slotCost: 9 }])
    })
    expect(await screen.findByText(/Inventory slots \d+\/6, \d over/)).toBeTruthy()
    act(() => void toast.dismiss())
  })
})
