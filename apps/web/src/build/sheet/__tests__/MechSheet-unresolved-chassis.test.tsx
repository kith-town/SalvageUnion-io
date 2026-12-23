/**
 * MechSheet — unresolved chassis tests (poster regions)
 *
 * When chassis cannot be resolved (null), the body must still render — the
 * accessible alert names the bogus chassisRef, the Identity/Vitals poster
 * regions and the hold stay functional with zero-derived maxima, and
 * installed item slugs keep their cards/fallbacks.
 */

import { describe, expect, test } from 'bun:test'
import { render, screen, within } from '@testing-library/react'
import type { Mech } from 'game-domain/schemas/mech'
import { FIXTURE_NOW } from '../../../components/__tests__/fixtures'
import { makeSingleUnitStore } from '../../../components/__tests__/mockEntityStore'
import { MechSheet } from '../MechSheet'
import { onTab } from './sheetTabs'

const fakeMech: Mech = {
  id: 'mech-unresolved-1',
  schemaVersion: 1,
  name: 'Ghost Frame',
  chassisRef: 'nonexistent-chassis-xyz',
  systems: ['mystery-system'],
  modules: [],
  cargoLots: [],
  conditions: [],
  currentSP: 5,
  currentEP: 4,
  currentHeat: 6,
  createdAt: FIXTURE_NOW,
  updatedAt: FIXTURE_NOW
}

describe('MechSheet — unresolved chassis (chassis=null)', () => {
  test('shows accessible notice referencing the unresolvable chassisRef', () => {
    render(
      <MechSheet mech={fakeMech} chassis={null} store={makeSingleUnitStore('mech', fakeMech)} />
    )

    expect(screen.getByRole('alert')).toBeTruthy()
    expect(screen.getByRole('alert').textContent).toContain('nonexistent-chassis-xyz')
  })

  test('the body still renders: Identity/Vitals regions, item fallback', () => {
    render(
      <MechSheet mech={fakeMech} chassis={null} store={makeSingleUnitStore('mech', fakeMech)} />
    )

    // The identity band stays available (maxima derive to 0, never crash): its
    // SP gauge renders even with no chassis resolved.
    expect(screen.getAllByText('Structure Points').length).toBeGreaterThan(0)
    // The unresolvable system slug falls back to the one unknown-item line.
    expect(screen.getByText('mystery-system')).toBeTruthy()
  })

  test('its hold still renders, against a zero cargo cap, its intake open in Edit', () => {
    render(
      onTab(
        'cargo',
        <MechSheet mech={fakeMech} chassis={null} store={makeSingleUnitStore('mech', fakeMech)} />
      )
    )
    expect(document.querySelector('[data-storage-side="mech"]')?.textContent).toContain('Cargo')
    expect(screen.getByLabelText(/new cargo name/i)).toBeTruthy()
  })

  test('no chassis-ability slab renders for an unknown chassis', () => {
    render(
      <MechSheet mech={fakeMech} chassis={null} store={makeSingleUnitStore('mech', fakeMech)} />
    )

    expect(screen.queryByText(/chassis ability/i)).toBeNull()
  })
})

describe('MechSheet — no chassis yet (r2 G2)', () => {
  const blank: Mech = { ...fakeMech, id: 'mech-blank-1', chassisRef: '', systems: [] }

  test('says so and offers the choice, in place of the system error', () => {
    render(<MechSheet mech={blank} chassis={null} store={makeSingleUnitStore('mech', blank)} />)

    expect(screen.queryByRole('alert')).toBeNull()
    // The act stands beside the line that says it (the Chassis group below keeps its own).
    const line = screen.getByText('No chassis yet').parentElement as HTMLElement
    expect(within(line).getByRole('button', { name: 'Choose chassis' })).toBeTruthy()
  })

  test('read-only, it says so with nothing to press', () => {
    render(
      <MechSheet mech={blank} chassis={null} readOnly store={makeSingleUnitStore('mech', blank)} />
    )

    expect(screen.getByText('No chassis yet')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Choose chassis' })).toBeNull()
  })
})
