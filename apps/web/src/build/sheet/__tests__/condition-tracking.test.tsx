/**
 * Condition tracking tests
 *
 * Asserts that:
 *   1. Clicking a mech system ConditionToggle calls store.update with the
 *      correct systemConditions patch.
 *   2. Clicking a mech module ConditionToggle calls store.update with the
 *      correct moduleConditions patch.
 *   3. Clicking a pilot equipment ConditionToggle calls store.update with the
 *      correct equipmentConditions patch.
 *   4. The displayed condition value reflects what is stored.
 *   5. In readOnly mode, toggling is a no-op (store.update not called).
 */

import { beforeAll, describe, expect, mock, test } from 'bun:test'
import { act, fireEvent, render, screen } from '@testing-library/react'
import type { Mech } from 'game-domain/schemas/mech'
import type { Pilot } from 'game-domain/schemas/pilot'
import { FIXTURE_NOW } from '../../../components/__tests__/fixtures'
import { hydrateStores } from '../../../components/__tests__/hydrateStores'
import { makeSingleUnitStore } from '../../../components/__tests__/mockEntityStore'
import { must } from '../../../components/__tests__/must'
import { LIVE_SHEET_MANUAL } from '../../../replica/provenance'
import { MechSheet } from '../MechSheet'
import { PilotSheet } from '../PilotSheet'

beforeAll(hydrateStores)

// ---------------------------------------------------------------------------
// Stub factories
// ---------------------------------------------------------------------------

const makeMechStubStore = (mech: Mech, update?: ReturnType<typeof mock>) =>
  makeSingleUnitStore('mech', mech, { update })

const makePilotStubStore = (pilot: Pilot, update?: ReturnType<typeof mock>) =>
  makeSingleUnitStore('pilot', pilot, { update })

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

const fakeChassis = {
  name: 'Iron Mongrel',
  structurePoints: 14,
  energyPoints: 6,
  heatCapacity: 8,
  systemSlots: 3,
  moduleSlots: 2,
  cargoCapacity: 4
}

const fakeMech: Mech = {
  id: 'mech-cond-1',
  schemaVersion: 1,
  name: 'Test Mech',
  chassisRef: 'iron-mongrel',
  systems: ['plasma-torch'],
  modules: ['reinforced-hull'],
  cargoLots: [],
  conditions: [],
  createdAt: FIXTURE_NOW,
  updatedAt: FIXTURE_NOW
}

const fakeMechWithConditions: Mech = {
  ...fakeMech,
  id: 'mech-cond-stored',
  systemConditions: { 'plasma-torch': 'damaged' },
  moduleConditions: { 'reinforced-hull': 'destroyed' }
}

const fakePilot: Pilot = {
  id: 'pilot-cond-1',
  schemaVersion: 1,
  name: 'Zara Quinn',
  callsign: 'Hex',
  classRef: 'scavenger',
  abilities: [],
  equipment: ['pistol'],
  motto: '',
  keepsake: '',
  appearance: '',
  background: '',
  conditions: [],
  createdAt: FIXTURE_NOW,
  updatedAt: FIXTURE_NOW
}

const fakePilotWithConditions: Pilot = {
  ...fakePilot,
  id: 'pilot-cond-stored',
  equipmentConditions: { pistol: 'damaged' }
}

// ---------------------------------------------------------------------------
// Mech system condition tests
// ---------------------------------------------------------------------------

describe('MechSheet — system status badge (#240)', () => {
  // Item condition now cycles via the card status badge:
  // aria label is `<subject> status: <Label>. Activate to mark <Next>`.
  test('clicking a system status badge calls store.update with systemConditions patch', async () => {
    const updateSpy = mock(async () => fakeMech)
    const mech: Mech = { ...fakeMech, modules: [] } // one badge only
    render(
      <MechSheet mech={mech} chassis={fakeChassis} store={makeMechStubStore(mech, updateSpy)} />
    )

    const badge = screen.getByRole('button', { name: /status: intact/i })
    await act(async () => {
      fireEvent.click(badge)
    })

    expect(updateSpy).toHaveBeenCalledWith(
      'mech',
      mech.id,
      {
        systemConditions: { 'plasma-torch': 'damaged' }
      },
      LIVE_SHEET_MANUAL
    )
  })

  test('displayed condition reflects stored systemConditions value', () => {
    render(
      <MechSheet
        mech={fakeMechWithConditions}
        chassis={fakeChassis}
        store={makeMechStubStore(fakeMechWithConditions)}
      />
    )

    // 'plasma-torch' is stored as 'damaged', 'reinforced-hull' as 'destroyed'
    expect(screen.getByRole('button', { name: /status: damaged/i })).toBeTruthy()
    expect(screen.getByRole('button', { name: /status: destroyed/i })).toBeTruthy()
  })

  test('readOnly: no interactive status badges, store.update never called', async () => {
    const updateSpy = mock(async () => fakeMech)
    render(
      <MechSheet
        mech={fakeMech}
        chassis={fakeChassis}
        store={makeMechStubStore(fakeMech, updateSpy)}
        readOnly
      />
    )

    expect(screen.queryByRole('button', { name: /status:/i })).toBeNull()
    expect(updateSpy).not.toHaveBeenCalled()
  })
})

// ---------------------------------------------------------------------------
// Mech module condition tests
// ---------------------------------------------------------------------------

describe('MechSheet — module status badge (#240)', () => {
  test('clicking a module status badge calls store.update with moduleConditions patch', async () => {
    const updateSpy = mock(async () => fakeMech)
    const mech: Mech = { ...fakeMech, systems: [] } // one badge only
    render(
      <MechSheet mech={mech} chassis={fakeChassis} store={makeMechStubStore(mech, updateSpy)} />
    )

    const badge = screen.getByRole('button', { name: /status: intact/i })
    await act(async () => {
      fireEvent.click(badge)
    })

    expect(updateSpy).toHaveBeenCalledWith(
      'mech',
      mech.id,
      {
        moduleConditions: { 'reinforced-hull': 'damaged' }
      },
      LIVE_SHEET_MANUAL
    )
  })
})

// ---------------------------------------------------------------------------
// Pilot equipment condition tests
// ---------------------------------------------------------------------------

describe('PilotSheet — equipment condition toggle (#240)', () => {
  // Equipment condition now cycles via the card status badge:
  // aria label is `<subject> status: <Label>. Activate to mark <Next>`.
  test('clicking an equipment status badge calls store.update with equipmentConditions patch', async () => {
    const updateSpy = mock(async () => fakePilot)
    render(<PilotSheet pilot={fakePilot} store={makePilotStubStore(fakePilot, updateSpy)} />)

    const toggle = screen.getByRole('button', { name: /status: intact/i })
    await act(async () => {
      fireEvent.click(toggle)
    })

    expect(updateSpy).toHaveBeenCalledWith(
      'pilot',
      fakePilot.id,
      {
        equipmentConditions: { pistol: 'damaged' }
      },
      LIVE_SHEET_MANUAL
    )
  })

  test('displayed condition reflects stored equipmentConditions value', () => {
    render(
      <PilotSheet
        pilot={fakePilotWithConditions}
        store={makePilotStubStore(fakePilotWithConditions)}
      />
    )

    // 'pistol' is stored as 'damaged'
    const toggle = screen.getByRole('button', { name: /status: damaged/i })
    expect(toggle).toBeTruthy()
  })

  test('readOnly: no interactive status badge, store.update never called', async () => {
    const updateSpy = mock(async () => fakePilot)
    render(
      <PilotSheet pilot={fakePilot} store={makePilotStubStore(fakePilot, updateSpy)} readOnly />
    )

    // Read state: the item is its shortform pill, with no status
    // control to press — and nothing is written.
    expect(screen.queryByRole('button', { name: /status:/i })).toBeNull()
    expect(screen.getAllByText(/pistol/i).length).toBeGreaterThan(0)
    expect(updateSpy).not.toHaveBeenCalled()
  })
})

// ---------------------------------------------------------------------------
// Stale-closure regression (formal-review fix): the handler must merge from the
// freshest store state, not the render-time prop, so a condition set by a prior
// (not-yet-re-rendered) toggle is preserved instead of being stomped.
// ---------------------------------------------------------------------------

describe('MechSheet — condition merge reads live store, not stale prop (#240 regression)', () => {
  test('preserves a prior condition that exists in the store but not in the render prop', async () => {
    const updateSpy = mock(async () => fakeMech)
    // Prop has NO conditions yet; the store (get) already holds a prior toggle.
    const propMech: Mech = { ...fakeMech, systemConditions: {} }
    const freshMech: Mech = {
      ...fakeMech,
      systemConditions: { 'prior-system': 'destroyed' }
    }
    // The store holds the FRESH mech (with the prior condition), unlike the prop.
    const store = makeSingleUnitStore('mech', freshMech, { update: updateSpy })

    render(<MechSheet mech={propMech} chassis={fakeChassis} store={store} />)

    const badge = must(
      screen.getAllByRole('button', {
        name: /status: intact/i
      })[0]
    )
    await act(async () => {
      fireEvent.click(badge)
    })

    // The patch must include BOTH the prior store condition and the new one —
    // proving the merge base came from store.get, not the empty prop map.
    expect(updateSpy).toHaveBeenCalledWith(
      'mech',
      fakeMech.id,
      {
        systemConditions: {
          'prior-system': 'destroyed',
          'plasma-torch': 'damaged'
        }
      },
      LIVE_SHEET_MANUAL
    )
  })
})
