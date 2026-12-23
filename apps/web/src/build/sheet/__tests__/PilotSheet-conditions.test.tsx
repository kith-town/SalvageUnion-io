/**
 * Pilot conditions tests
 *
 * Conditions live in the pilot hero as the Conditions inset, so
 * these tests render the full Sheet (pilot branch) rather than the body-only
 * PilotSheet.
 *
 * Asserts that:
 *   1. Existing conditions render as chips.
 *   2. Adding a condition via the "+ Add" affordance calls store.update with
 *      { conditions: [...existing, new] }.
 *   3. Removing a condition calls store.update with the condition filtered out.
 *   4. readOnly: chips render but no add/remove affordance, store.update unused.
 */

import { beforeAll, describe, expect, mock, spyOn, test } from 'bun:test'
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import type { Pilot } from 'game-domain/schemas/pilot'
import { pilotFixture } from '../../../components/__tests__/fixtures'
import { hydrateStores } from '../../../components/__tests__/hydrateStores'
import {
  makeEntityLookupMock,
  makeSingleUnitStore,
  makeSoftLinkStoreMock
} from '../../../components/__tests__/mockEntityStore'
import { LIVE_SHEET_MANUAL } from '../../../replica/provenance'
import { Sheet } from '../Sheet'

beforeAll(hydrateStores)

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const basePilot = pilotFixture({
  id: 'pilot-cond-sheet-1',
  name: 'Yara Voss',
  callsign: 'Ghost',
  currentHP: 10,
  currentAP: 4
})

function makeStubStore(pilot: Pilot, update?: ReturnType<typeof mock>) {
  return makeSingleUnitStore('pilot', pilot, { update })
}

function renderPilotSheet(pilot: Pilot, updateSpy?: ReturnType<typeof mock>, readOnly = false) {
  return render(
    <Sheet
      kind="pilot"
      id={pilot.id}
      entityStore={makeEntityLookupMock([pilot])}
      softLinkStore={makeSoftLinkStoreMock()}
      store={makeStubStore(pilot, updateSpy)}
      readOnly={readOnly}
    />
  )
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('Pilot sheet — conditions display (#254)', () => {
  test('renders existing conditions as chips in the hero inset', () => {
    const pilot: Pilot = { ...basePilot, conditions: ['Exposed', 'Impaired'] }
    renderPilotSheet(pilot)
    // Marked on the strip, and in Edit written in the list under it.
    const strip = document.querySelector<HTMLElement>('.su-mast') as HTMLElement
    expect(within(strip).getByText('Exposed')).toBeTruthy()
    expect(within(strip).getByText('Impaired')).toBeTruthy()
  })

  test('shows the one empty state with no conditions', () => {
    renderPilotSheet(basePilot)
    expect(screen.getByText('No conditions yet.')).toBeTruthy()
  })
})

describe('Pilot sheet — adding conditions (#254)', () => {
  test('adding a condition calls store.update with appended conditions', async () => {
    const updateSpy = mock(async () => basePilot)
    renderPilotSheet(basePilot, updateSpy)

    const addButton = screen.getByRole('button', { name: /add condition/i })
    await act(async () => {
      fireEvent.click(addButton)
    })

    const input = screen.getByRole('textbox', { name: /new condition/i })
    await act(async () => {
      fireEvent.change(input, { target: { value: 'Exposed' } })
      fireEvent.keyDown(input, { key: 'Enter' })
    })

    expect(updateSpy).toHaveBeenCalledWith(
      'pilot',
      basePilot.id,
      {
        conditions: ['Exposed']
      },
      LIVE_SHEET_MANUAL
    )
  })

  test('appends to existing conditions rather than replacing', async () => {
    const pilot: Pilot = { ...basePilot, conditions: ['Impaired'] }
    const updateSpy = mock(async () => pilot)
    renderPilotSheet(pilot, updateSpy)

    const addButton = screen.getByRole('button', { name: /add condition/i })
    await act(async () => {
      fireEvent.click(addButton)
    })

    const input = screen.getByRole('textbox', { name: /new condition/i })
    await act(async () => {
      fireEvent.change(input, { target: { value: 'Exposed' } })
      fireEvent.keyDown(input, { key: 'Enter' })
    })

    expect(updateSpy).toHaveBeenCalledWith(
      'pilot',
      pilot.id,
      {
        conditions: ['Impaired', 'Exposed']
      },
      LIVE_SHEET_MANUAL
    )
  })

  test('does not add a blank condition', async () => {
    const updateSpy = mock(async () => basePilot)
    renderPilotSheet(basePilot, updateSpy)

    const addButton = screen.getByRole('button', { name: /add condition/i })
    await act(async () => {
      fireEvent.click(addButton)
    })

    const input = screen.getByRole('textbox', { name: /new condition/i })
    await act(async () => {
      fireEvent.change(input, { target: { value: '   ' } })
      fireEvent.keyDown(input, { key: 'Enter' })
    })

    expect(updateSpy).not.toHaveBeenCalled()
  })

  test('does not add a case-insensitive duplicate', async () => {
    const pilot: Pilot = { ...basePilot, conditions: ['Exposed'] }
    const updateSpy = mock(async () => pilot)
    renderPilotSheet(pilot, updateSpy)

    const addButton = screen.getByRole('button', { name: /add condition/i })
    await act(async () => {
      fireEvent.click(addButton)
    })

    const input = screen.getByRole('textbox', { name: /new condition/i })
    await act(async () => {
      fireEvent.change(input, { target: { value: 'exposed' } })
      fireEvent.keyDown(input, { key: 'Enter' })
    })

    expect(updateSpy).not.toHaveBeenCalled()
  })
})

describe('Pilot sheet — removing conditions (#254)', () => {
  test('removing a condition calls store.update with it filtered out', async () => {
    const pilot: Pilot = { ...basePilot, conditions: ['Exposed', 'Impaired'] }
    const updateSpy = mock(async () => pilot)
    renderPilotSheet(pilot, updateSpy)

    const removeButton = screen.getByRole('button', {
      name: /remove condition exposed/i
    })
    await act(async () => {
      fireEvent.click(removeButton)
    })

    expect(updateSpy).toHaveBeenCalledWith(
      'pilot',
      pilot.id,
      {
        conditions: ['Impaired']
      },
      LIVE_SHEET_MANUAL
    )
  })
})

describe('Pilot sheet — conditions readOnly (#254)', () => {
  test('renders chips but no add/remove affordance', () => {
    const pilot: Pilot = { ...basePilot, conditions: ['Exposed'] }
    renderPilotSheet(pilot, undefined, true)

    expect(screen.getByText('Exposed')).toBeTruthy()
    expect(screen.queryByRole('button', { name: /add condition/i })).toBeNull()
    expect(screen.queryByRole('button', { name: /remove condition/i })).toBeNull()
  })

  test('store.update is never called in readOnly mode', () => {
    const pilot: Pilot = { ...basePilot, conditions: ['Exposed'] }
    const updateSpy = mock(async () => pilot)
    renderPilotSheet(pilot, updateSpy, true)

    expect(updateSpy).not.toHaveBeenCalled()
  })
})

describe('Pilot sheet: injuries', () => {
  const hurt: Pilot = { ...basePilot, injuries: [{ severity: 'major', note: 'broken arm' }] }

  test('Edit takes an injury with its note, and one with none', async () => {
    const updateSpy = mock(async () => hurt)
    renderPilotSheet(hurt, updateSpy)
    fireEvent.click(screen.getByRole('button', { name: 'Add Minor Injury' }))
    const note = screen.getByRole('textbox', { name: 'What happened: Minor Injury' })
    fireEvent.change(note, { target: { value: ' burns ' } })
    await act(async () => fireEvent.keyDown(note, { key: 'Enter' }))
    expect(updateSpy).toHaveBeenLastCalledWith(
      'pilot',
      hurt.id,
      { injuries: [...(hurt.injuries ?? []), { severity: 'minor', note: 'burns' }] },
      LIVE_SHEET_MANUAL
    )

    fireEvent.click(screen.getByRole('button', { name: 'Add Major Injury' }))
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Add Major Injury' })))
    expect(updateSpy).toHaveBeenLastCalledWith(
      'pilot',
      hurt.id,
      { injuries: [...(hurt.injuries ?? []), { severity: 'major', note: '' }] },
      LIVE_SHEET_MANUAL
    )
  })

  test('Escape leaves it, and its × heals one', async () => {
    const updateSpy = mock(async () => hurt)
    renderPilotSheet(hurt, updateSpy)
    fireEvent.click(screen.getByRole('button', { name: 'Add Minor Injury' }))
    fireEvent.keyDown(screen.getByRole('textbox', { name: /What happened/ }), { key: 'Escape' })
    expect(updateSpy).not.toHaveBeenCalled()
    await act(async () =>
      fireEvent.click(screen.getByRole('button', { name: /Remove injury.*broken arm/i }))
    )
    expect(updateSpy).toHaveBeenLastCalledWith(
      'pilot',
      hurt.id,
      { injuries: [] },
      LIVE_SHEET_MANUAL
    )
  })

  test('leaving the field with a note in it takes the injury; Cancel never does', async () => {
    const updateSpy = mock(async () => hurt)
    renderPilotSheet(hurt, updateSpy)
    const open = () => {
      fireEvent.click(screen.getByRole('button', { name: 'Add Minor Injury' }))
      const note = screen.getByRole('textbox', { name: /What happened/ })
      fireEvent.change(note, { target: { value: 'burns' } })
      return note
    }
    const first = open()
    const cancel = screen.getByRole('button', { name: 'Cancel' })
    fireEvent.blur(first, { relatedTarget: cancel })
    fireEvent.click(cancel)
    expect(updateSpy).not.toHaveBeenCalled()
    const second = open()
    // Off to another window: the field is still being typed in.
    const focused = spyOn(document, 'hasFocus').mockReturnValue(false)
    await act(async () => fireEvent.blur(second))
    expect(updateSpy).not.toHaveBeenCalled()
    focused.mockReturnValue(true)
    await act(async () => fireEvent.blur(second))
    focused.mockRestore()
    expect(updateSpy).toHaveBeenCalledTimes(1)
    // By keyboard, past its own buttons and out.
    open()
    fireEvent.focusOut(screen.getByRole('button', { name: 'Cancel' }))
    await act(async () => undefined)
    expect(updateSpy).toHaveBeenCalledTimes(2)
  })

  test('a double press on one × never heals its twin; a press on each heals both', async () => {
    const twins: Pilot = {
      ...basePilot,
      injuries: [
        { severity: 'minor', note: '' },
        { severity: 'minor', note: '' }
      ]
    }
    const answers: (() => void)[] = []
    const updateSpy = mock(() => new Promise<Pilot>(resolve => answers.push(() => resolve(twins))))
    renderPilotSheet(twins, updateSpy)
    const [first, second] = screen.getAllByRole('button', { name: /Remove injury/ })
    if (first === undefined || second === undefined) throw new Error('no ×')
    fireEvent.click(first)
    fireEvent.click(first)
    fireEvent.click(second)
    await act(async () => {
      for (const answer of answers) answer()
    })
    expect(updateSpy).toHaveBeenCalledTimes(2)
  })

  test('Read says each injury, with nothing to press', () => {
    renderPilotSheet(hurt, undefined, true)
    expect(screen.getByText('Major Injury: broken arm')).toBeTruthy()
    expect(screen.queryByRole('button', { name: /Injury/ })).toBeNull()
  })
})
