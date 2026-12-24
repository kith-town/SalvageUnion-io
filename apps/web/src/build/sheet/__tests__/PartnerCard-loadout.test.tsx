/**
 * PartnerCard — a companion's loadout is editable: Edit offers Manage Systems
 * and Manage Modules (the mech sheet's picker, since a companion attaches them
 * by mech rules, Core Book p.68), even before anything is installed; Read
 * offers neither.
 *
 * Conventions: toBeTruthy() not toBeInTheDocument(), dep-injected store.
 */

import { describe, expect, mock, test } from 'bun:test'
import { act, fireEvent, render, screen } from '@testing-library/react'
import type { PartnerInstance } from 'game-domain/schemas/partner'
import { chooseCondition } from '../../../components/__tests__/chooseCondition'
import { pilotFixture } from '../../../components/__tests__/fixtures'
import { makeSingleUnitStore } from '../../../components/__tests__/mockEntityStore'
import { toast } from '../../../components/index'
import { inPartnerTurn } from '../../../lib/partnerTurn'
import { PartnerCard } from '../PartnerCard'

const companion: PartnerInstance = {
  id: 'p-rex',
  hostRef: 'mecha-companion',
  hostSchema: 'equipment',
  name: 'Rex',
  systems: [],
  modules: [],
  conditions: []
} as PartnerInstance

function renderCard(readOnly = false) {
  const pilot = pilotFixture({
    id: 'pilot-1',
    equipment: ['mecha-companion'],
    partners: [companion]
  })
  const update = mock(async () => pilot)
  const store = makeSingleUnitStore('pilot', pilot, { update })
  render(
    <PartnerCard
      found={{ partner: companion, hostKind: 'pilot', host: pilot }}
      store={store}
      readOnly={readOnly}
    />
  )
}

describe('PartnerCard — loadout editing', () => {
  test('Edit offers Manage Systems and Manage Modules on an empty companion', () => {
    renderCard()
    expect(screen.getByRole('button', { name: /manage systems/i })).toBeTruthy()
    expect(screen.getByRole('button', { name: /manage modules/i })).toBeTruthy()
  })

  test('Manage Systems opens the install picker', () => {
    renderCard()
    fireEvent.click(screen.getByRole('button', { name: /manage systems/i }))
    expect(screen.getByRole('dialog', { name: 'Manage Systems' })).toBeTruthy()
  })

  test('Read offers no loadout controls', () => {
    renderCard(true)
    expect(screen.queryByRole('button', { name: /manage systems/i })).toBeNull()
    expect(screen.queryByRole('button', { name: /manage modules/i })).toBeNull()
  })
})

describe('PartnerCard — a change waiting behind another', () => {
  /** Rex with two Red Lasers, the second Damaged, a write to them still out: `land` it as `after`. */
  function waiting(after: Partial<PartnerInstance>) {
    const armed = {
      ...companion,
      systems: ['red-laser', 'red-laser', 'escape-hatch'],
      systemConditions: { 'red-laser#2': 'damaged' }
    } as PartnerInstance
    let host = pilotFixture({ id: 'pilot-2', equipment: ['mecha-companion'], partners: [armed] })
    const update = mock(async (_type: string, _id: string, patch: object) => {
      host = { ...host, ...patch }
      return host
    })
    const store = makeSingleUnitStore('pilot', host, { get: () => host, update } as never)
    render(<PartnerCard found={{ partner: armed, hostKind: 'pilot', host }} store={store} />)
    let done = () => {}
    void inPartnerTurn('pilot-2', () => new Promise<void>(resolve => (done = resolve)))
    const land = () =>
      act(async () => {
        host = { ...host, partners: [{ ...armed, ...after }] }
        done()
      })
    return { land, rex: () => host.partners?.[0], update }
  }
  const oneOff = {
    systems: ['red-laser', 'escape-hatch'],
    systemConditions: { 'red-laser': 'damaged' as const }
  }
  const mark = async (at: number, as: 'Damaged' | 'Destroyed') => {
    const badge = screen.getAllByRole('button', { name: /intact|damaged/i })[at]
    if (!badge) throw new Error('no status')
    await chooseCondition(badge, as)
  }

  test('is made on what that one left, and keeps the copies under their new keys', async () => {
    const { land, rex } = waiting(oneOff)
    await mark(2, 'Damaged')
    await land()
    expect(rex()?.systemConditions).toEqual({ 'red-laser': 'damaged', 'escape-hatch': 'damaged' })
  })

  test('two copies of one part taken off before either is answered both go', async () => {
    const { land, rex } = waiting({})
    const [first, second] = screen.getAllByRole('button', { name: /remove red laser/i })
    if (!first || !second) throw new Error('no remove')
    fireEvent.click(first)
    fireEvent.click(second)
    await land()
    await act(async () => Bun.sleep(5))
    expect(rex()?.systems).toEqual(['escape-hatch'])
  })

  test('for a copy whose key is another’s by then changes nothing, and says so', async () => {
    const { land, update } = waiting(oneOff)
    await mark(1, 'Destroyed')
    await land()
    expect(update).not.toHaveBeenCalled()
    expect(toast.getToasts().length).toBeGreaterThan(0)
    toast.dismiss()
  })
})
