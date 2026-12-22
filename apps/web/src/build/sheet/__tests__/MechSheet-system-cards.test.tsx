/**
 * MechSheet — system/module entity cards on the LiveSheet body.
 *
 * Systems and modules render as full ReferenceEntityCard cards with
 * a status badge (Intact → Damaged → Destroyed cycle persists through the
 * store) — the per-item conditions vocabulary.
 *
 * Asserts:
 *   1. A real system resolves and renders as a card (name + a stat).
 *   2. The status badge cycle persists via store.update (intact → damaged).
 *   3. An unresolvable slug falls back to plain text (no crash) and its
 *      status badge still persists.
 *
 * Conventions: toBeTruthy() not toBeInTheDocument(), no mock.module(),
 * dep-injected store.
 */

import { describe, expect, mock, test } from 'bun:test'
import { act, fireEvent, render, screen } from '@testing-library/react'
import type { Mech } from 'game-domain/schemas/mech'
import { expandCards } from '../../../components/__tests__/expandCards'
import { FIXTURE_NOW } from '../../../components/__tests__/fixtures'
import { makeSingleUnitStore } from '../../../components/__tests__/mockEntityStore'
import { LIVE_SHEET_MANUAL } from '../../../replica/provenance'
import { WritesBlockedOffline } from '../../../replica/sync'
import { MechSheet } from '../MechSheet'

// A real, choice-free system. ".50 Cal Machine Gun" is TL1 and renders with a
// recognisable name + a "Tech Level" stat.
const REAL_SYSTEM = '.50 Cal Machine Gun'

const fakeChassis = {
  name: 'Iron Mongrel',
  structurePoints: 14,
  energyPoints: 6,
  heatCapacity: 8,
  systemSlots: 3,
  moduleSlots: 2,
  cargoCapacity: 4
}

function makeMech(overrides: Partial<Mech>): Mech {
  return {
    id: 'mech-cards-1',
    schemaVersion: 1,
    name: 'Card Test Mech',
    chassisRef: 'iron-mongrel',
    systems: [],
    modules: [],
    cargoLots: [],
    conditions: [],
    createdAt: FIXTURE_NOW,
    updatedAt: FIXTURE_NOW,
    ...overrides
  }
}

function makeStubStore(mech: Mech, update?: ReturnType<typeof mock>) {
  return makeSingleUnitStore('mech', mech, { update })
}

describe('MechSheet — system/module entity cards', () => {
  test('a real system renders as a card with its name and a stat', () => {
    const mech = makeMech({ systems: [REAL_SYSTEM] })
    render(<MechSheet mech={mech} chassis={fakeChassis} store={makeStubStore(mech)} />)
    // Item cards ship collapsed, so the foot stats are not in the DOM until the
    // card is opened — the same affordance a player clicks.
    expandCards()

    // Name (from the reference entity, not the bare slug span).
    expect(screen.getAllByText(REAL_SYSTEM).length).toBeGreaterThan(0)
    // A stat surfaced by the entity display. 'Slots' rather than 'Tech Level':
    // the identity panel's Tech Level FIELD is gone (it is chassis-derived and
    // reads off the static-stats strip), while 'Slots' appears only on an item
    // card — so this still proves the CARD rendered, not the strip. Cased as
    // the DOM has it; the all-caps is a CSS transform, which text queries do
    // not see.
    expect(screen.getAllByText('Slots').length).toBeGreaterThan(0)
  })

  test('the status badge cycle persists via store.update (intact → damaged)', async () => {
    const mech = makeMech({ systems: [REAL_SYSTEM] })
    const updateSpy = mock(async () => mech)
    render(<MechSheet mech={mech} chassis={fakeChassis} store={makeStubStore(mech, updateSpy)} />)

    const badge = screen.getByRole('button', { name: /status: intact/i })
    await act(async () => {
      fireEvent.click(badge)
    })

    expect(updateSpy).toHaveBeenCalledWith(
      'mech',
      mech.id,
      {
        systemConditions: { [REAL_SYSTEM]: 'damaged' }
      },
      LIVE_SHEET_MANUAL
    )
  })

  test('an unresolvable module slug falls back to plain text and still cycles', async () => {
    const mech = makeMech({ modules: ['totally-not-a-real-module'] })
    const updateSpy = mock(async () => mech)
    render(<MechSheet mech={mech} chassis={fakeChassis} store={makeStubStore(mech, updateSpy)} />)

    // Fallback: the raw slug text is rendered (no crash).
    expect(screen.getByText('totally-not-a-real-module')).toBeTruthy()

    const badge = screen.getByRole('button', { name: /status: intact/i })
    await act(async () => {
      fireEvent.click(badge)
    })

    expect(updateSpy).toHaveBeenCalledWith(
      'mech',
      mech.id,
      {
        moduleConditions: { 'totally-not-a-real-module': 'damaged' }
      },
      LIVE_SHEET_MANUAL
    )
  })

  test('in Read, whoever may write it marks a part from its open row, and steps a Damaged one on its line', async () => {
    const mech = makeMech({
      systems: ['red-laser', 'floodlights'],
      systemConditions: { floodlights: 'damaged' }
    })
    const updateSpy = mock(async () => mech)
    const store = makeStubStore(mech, updateSpy)
    const { rerender } = render(
      <MechSheet mech={mech} chassis={fakeChassis} store={store} readOnly live />
    )
    // Only what is wrong shows on the lines; an Intact part's step waits in its open row.
    expect(screen.getAllByRole('button', { name: /status:/i })).toHaveLength(1)
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /status: damaged/i }))
    })
    expect(updateSpy).toHaveBeenCalledWith(
      'mech',
      mech.id,
      { systemConditions: { floodlights: 'destroyed' } },
      LIVE_SHEET_MANUAL
    )
    fireEvent.click(screen.getByRole('button', { name: /Red Laser/, expanded: false }))
    expect(screen.getByRole('button', { name: /status: intact/i })).toBeTruthy()
    rerender(<MechSheet mech={mech} chassis={fakeChassis} store={store} readOnly />)
    expect(screen.queryAllByRole('button', { name: /status:/i })).toHaveLength(0)
  })

  test('a damaged status badge cycles on to destroyed', async () => {
    const mech = makeMech({
      systems: [REAL_SYSTEM],
      systemConditions: { [REAL_SYSTEM]: 'damaged' }
    })
    const updateSpy = mock(async () => mech)
    render(<MechSheet mech={mech} chassis={fakeChassis} store={makeStubStore(mech, updateSpy)} />)

    const badge = screen.getByRole('button', { name: /status: damaged/i })
    await act(async () => {
      fireEvent.click(badge)
    })

    expect(updateSpy).toHaveBeenCalledWith(
      'mech',
      mech.id,
      {
        systemConditions: { [REAL_SYSTEM]: 'destroyed' }
      },
      LIVE_SHEET_MANUAL
    )
  })
})

describe('MechSheet — a refused item write is handled', () => {
  test('a refused status cycle is not left as an unhandled rejection (CANTINA-D)', async () => {
    // The cycle awaits its write so the destroyed-undo toast never fires off a
    // write that did not land. Before it ran through `runWrite`, that await's
    // rejection — `WritesBlockedOffline` mid-handshake, or a record the backend
    // no longer has — escaped the `void` at the call site with nothing said.
    const mech = makeMech({ systems: [REAL_SYSTEM] })
    const updateSpy = mock(async () => {
      throw new WritesBlockedOffline('settling')
    })
    const unhandled: unknown[] = []
    const onUnhandled = (reason: unknown) => {
      unhandled.push(reason)
    }
    process.on('unhandledRejection', onUnhandled)
    try {
      render(<MechSheet mech={mech} chassis={fakeChassis} store={makeStubStore(mech, updateSpy)} />)
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: /status: intact/i }))
      })
      // One macrotask, so a rejection with no handler has been reported.
      await act(async () => {
        await new Promise(resolve => setTimeout(resolve, 0))
      })

      expect(updateSpy).toHaveBeenCalled()
      expect(unhandled).toEqual([])
    } finally {
      process.off('unhandledRejection', onUnhandled)
    }
  })
})
