import { makeSingleUnitStore } from '../../../components/__tests__/mockEntityStore'
import type { UnitsStore } from '../../../replica/units'
/**
 * Destroyed-undo toast tests.
 *
 * Cycling an item's status badge onto 'destroyed' persists the change (the
 * player stays in control per ADR-007) AND fires a toast whose Undo action
 * restores the previous condition. The Toaster (the kit's) is mounted alongside
 * the sheet, mirroring the app-wide mount in routes/__root.tsx.
 */

import { afterEach, beforeEach, describe, expect, mock, test } from 'bun:test'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import type { Mech } from 'game-domain/schemas/mech'
import { FIXTURE_NOW } from '../../../components/__tests__/fixtures'
import { must } from '../../../components/__tests__/must'
import { ToasterMount, toast } from '../../../components/index'
import { MechSheet } from '../MechSheet'

// A mounting Toaster replays every toast still active, including ones other
// files raised without a Toaster; their timers would then fire outside act().
beforeEach(() => {
  toast.dismiss()
})

afterEach(() => {
  // Sonner's toast state is module-global — clear it so toasts never leak
  // between tests (other suites fire destroyedUndoToast without a Toaster).
  toast.dismiss()
  cleanup()
})

const SYSTEM_SLUG = 'buzz-saw'

const fakeMech: Mech = {
  id: 'mech-undo-1',
  schemaVersion: 1,
  name: 'Undo Test Mech',
  chassisRef: 'iron-mongrel',
  systems: [SYSTEM_SLUG],
  modules: [],
  cargoLots: [],
  conditions: [],
  // One click on the badge cycles damaged → destroyed.
  systemConditions: { [SYSTEM_SLUG]: 'damaged' },
  currentSP: 10,
  currentHeat: 2,
  createdAt: FIXTURE_NOW,
  updatedAt: FIXTURE_NOW
}

const fakeChassis = {
  name: 'Iron Mongrel',
  structurePoints: 12,
  energyPoints: 6,
  heatCapacity: 8,
  systemSlots: 3,
  moduleSlots: 2,
  cargoCapacity: 4
}

type CapturedUpdate = { id: string; patch: Partial<Mech> }

function makeStore(mech: Mech, captured: CapturedUpdate[]): UnitsStore {
  let current = mech
  const updateMock = mock(async (_type: string, id: string, patch: Partial<Mech>) => {
    captured.push({ id, patch })
    current = { ...current, ...patch }
    return current
  })
  return makeSingleUnitStore('mech', () => current, { update: updateMock })
}

describe('MechSheet — destroyed-undo toast', () => {
  test('cycling onto destroyed persists, toasts, and Undo restores the previous condition', async () => {
    const captured: CapturedUpdate[] = []
    render(
      <>
        <ToasterMount />
        <MechSheet mech={fakeMech} chassis={fakeChassis} store={makeStore(fakeMech, captured)} />
      </>
    )

    // The status badge is the only 'damaged'-styled button on the item card.
    const badge = screen.getByRole('button', { name: /damaged/i })
    await act(async () => {
      fireEvent.click(badge)
    })

    // The destructive write went through immediately (player-driven).
    expect(captured.length).toBe(1)
    expect(must(captured[0]).patch.systemConditions?.[SYSTEM_SLUG]).toBe('destroyed')

    // Toast with an Undo action fired — scope BOTH lookups to THIS toast.
    //
    // The document's toaster lives in the body, outside Testing Library's
    // `cleanup()`, so toasts raised earlier in a test can still be up when
    // this one runs. The Undo lookup was already scoped for that reason; the text
    // lookup was not, and matched on the generic `/marked Destroyed/i`.
    //
    // Under Sonner 2.0.8 that started failing for real: an earlier test's
    // ".50 Cal Machine Gun marked Destroyed" toast was still on screen, so
    // `findByText` matched two elements and threw "Found multiple elements"
    // — nothing to do with the assertion this test exists to make. Matching on
    // the item this test actually destroyed cannot collide with another test's.
    const toastText = await screen.findByText(new RegExp(`${SYSTEM_SLUG} marked Destroyed`, 'i'))
    const toastEl = toastText.closest('[part="toast"]') as HTMLElement
    const undoBtn = within(toastEl).getByRole('button', { name: /undo/i })

    await act(async () => {
      fireEvent.click(undoBtn)
    })

    expect(captured.length).toBe(2)
    expect(must(captured[1]).patch.systemConditions?.[SYSTEM_SLUG]).toBe('damaged')
  })

  test('cycling onto damaged fires no toast', async () => {
    const captured: CapturedUpdate[] = []
    const intactMech: Mech = { ...fakeMech, systemConditions: {} }
    render(
      <>
        <ToasterMount />
        <MechSheet
          mech={intactMech}
          chassis={fakeChassis}
          store={makeStore(intactMech, captured)}
        />
      </>
    )

    const badge = screen.getByRole('button', { name: /intact/i })
    await act(async () => {
      fireEvent.click(badge)
    })

    expect(must(captured[0]).patch.systemConditions?.[SYSTEM_SLUG]).toBe('damaged')
    expect(screen.queryByText(/marked Destroyed/i)).toBeNull()
  })

  test('removing a system lands at once, toasts, and Undo puts the loadout back (U10)', async () => {
    const captured: CapturedUpdate[] = []
    const { useSheetModeStore } = await import('../sheetMode.model')
    useSheetModeStore.getState().setEditing(true)
    render(
      <>
        <ToasterMount />
        <MechSheet mech={fakeMech} chassis={fakeChassis} store={makeStore(fakeMech, captured)} />
      </>
    )
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /^Remove /i }))
    })
    useSheetModeStore.getState().setEditing(false)
    expect(must(captured[0]).patch.systems).toEqual([])

    const toastText = await screen.findByText(/^Removed .+\.$/)
    const toastEl = toastText.closest('[part="toast"]') as HTMLElement
    await act(async () => {
      fireEvent.click(within(toastEl).getByRole('button', { name: /undo/i }))
    })
    expect(must(captured[captured.length - 1]).patch.systems).toEqual([SYSTEM_SLUG])
  })
})
