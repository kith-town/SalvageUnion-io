/**
 * Every sheet in one column (`usePhone`): one quiet line says who it is, its
 * numbers are one row of counters, and what it can do now is a list, each with
 * a button that opens the Roll on it and rules that open in place.
 */

import { afterEach, beforeAll, beforeEach, describe, expect, mock, test } from 'bun:test'
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { crawlerFixture, mechFixture, pilotFixture } from '../../../components/__tests__/fixtures'
import { hydrateStores } from '../../../components/__tests__/hydrateStores'
import {
  makeEntityLookupMock,
  makeSingleUnitStore,
  makeSoftLinkStoreMock
} from '../../../components/__tests__/mockEntityStore'
import { Sheet } from '../Sheet'
import { SheetModeContext } from '../sheetMode.model'

beforeAll(hydrateStores)

const realMatchMedia = window.matchMedia
beforeEach(() => {
  // Every width query answers no (a phone), and so does `print`.
  window.matchMedia = (() => ({
    matches: false,
    addEventListener: () => {},
    removeEventListener: () => {}
  })) as unknown as typeof window.matchMedia
})
afterEach(() => {
  window.matchMedia = realMatchMedia
})

const pilot = pilotFixture({
  id: 'phone-pilot',
  name: 'Yara Voss',
  callsign: 'Ghost',
  classRef: 'engineer',
  abilities: ['patch'],
  currentHP: 7
})
const mech = mechFixture({
  id: 'phone-mech',
  name: 'Iron Mongrel',
  chassisRef: 'mule',
  systems: ['mini-mortar'],
  modules: ['survey-scanner']
})
const crawler = crawlerFixture({
  id: 'phone-crawler',
  name: 'Tenacity',
  techLevel: 2,
  type: 'battle',
  systems: ['120mm-cannon']
})

/** The sheet of `unit` on a phone, in Read, or in Edit. */
function draw(
  kind: 'pilot' | 'mech' | 'crawler',
  unit: typeof pilot | typeof mech | typeof crawler,
  { editing = false, readOnly = false } = {}
) {
  const update = mock(async () => unit)
  const { container } = render(
    <SheetModeContext.Provider value={{ editing, setEditing: () => {} }}>
      <Sheet
        kind={kind}
        id={unit.id}
        entityStore={makeEntityLookupMock([unit])}
        softLinkStore={makeSoftLinkStoreMock()}
        store={makeSingleUnitStore(kind, unit, { update })}
        readOnly={readOnly}
      />
    </SheetModeContext.Provider>
  )
  return { container, update }
}

const list = () => within(screen.getByRole('region', { name: 'Actions' }))

/** Each act as its list says it: name, quiet line, and what its button is called. */
const acts = () =>
  list()
    .getAllByRole('listitem')
    .map(line => [
      line.querySelector('.su-act__name')?.textContent,
      line.querySelector('.su-act__note')?.textContent,
      line.querySelector('.su-act__go')?.getAttribute('aria-label')
    ])

describe('a sheet on a phone', () => {
  test('a pilot: who they are, their numbers, and an ability with its price', async () => {
    const { container, update } = draw('pilot', pilot)
    expect(container.querySelector('.su-sheet-line')?.textContent).toBe('Yara Voss · Engineer')
    expect(container.querySelector('.su-counters')?.textContent).toContain('HP7/10')
    expect(acts()).toEqual([
      ['Area Salvage', 'Ability · Close Range · long action', 'Use Area Salvage, 1 AP']
    ])
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Decrease Hit Points' }), { detail: 1 })
    })
    expect(container.querySelector('.su-counters')?.textContent).toContain('HP6/10')
    await act(async () => {
      await new Promise(resolve => setTimeout(resolve, 700))
    })
    expect(update.mock.calls.at(-1) as unknown[]).toContainEqual({ currentHP: 6 })
  })

  test('a mech: uses left and Energy are said, and the button opens the Roll on it', () => {
    draw('mech', mech)
    expect(acts()).toEqual([
      [
        'Mini Mortar',
        'Damage 5 SP · Medium Range · turn action · 5 of 5 left',
        'Attack with Mini Mortar'
      ],
      ['Survey Scanner', 'Long Range · short action', 'Use Survey Scanner, 2 EP']
    ])
    fireEvent.click(list().getByRole('button', { name: 'Attack with Mini Mortar' }))
    expect(screen.getByRole('dialog').textContent).toContain('Spends 1 use, leaves 4')
  })

  test('the name opens its rules under the line, and closes them', () => {
    const { container } = draw('mech', mech)
    const name = list().getByRole('button', { name: /^Mini Mortar/ })
    expect(name.getAttribute('aria-expanded')).toBe('false')
    fireEvent.click(name)
    expect(name.getAttribute('aria-expanded')).toBe('true')
    const rules = document.getElementById(name.getAttribute('aria-controls') ?? '')
    expect(rules?.textContent).toBeTruthy()
    fireEvent.click(name)
    expect(container.querySelector('.su-act__rules')).toBeNull()
  })

  test('a crawler: its upkeep and upgrade lead its weapons', () => {
    draw('crawler', crawler)
    expect(acts()).toEqual([
      ['Pay Upkeep', '5 Scrap, Tech 2 or better', 'Pay: Pay Upkeep'],
      ['Upgrade', '0 of 30 Scrap banked', 'Upgrade'],
      ['120mm Cannon', 'Damage 6 SP · Long Range · turn action', 'Attack with 120mm Cannon']
    ])
    fireEvent.click(screen.getByRole('button', { name: 'Pay: Pay Upkeep' }))
    expect(screen.getByRole('dialog')).toBeTruthy()
  })

  test('Edit sets each maximum on its own line, and lists no actions', () => {
    const { container } = draw('mech', mech, { editing: true })
    const lines = container.querySelector('.su-marks') as HTMLElement
    for (const name of ['SP', 'EP', 'Heat'])
      expect(
        within(lines).getByRole('button', { name: new RegExp(`^Override ${name} max`) })
      ).toBeTruthy()
    expect(screen.queryByRole('region', { name: 'Actions' })).toBeNull()
  })

  test('a crawler’s Edit: Pay Upkeep and Add Scrap each stand on the line of the number they change', () => {
    draw('crawler', crawler, { editing: true })
    const lineOf = (name: string) =>
      screen.getByRole('button', { name }).closest('.su-strip__cell')?.textContent
    expect(lineOf('Pay Upkeep')).toStartWith('Upkeep')
    expect(lineOf('Add Scrap')).toStartWith('Upgrade Pool')
  })

  test('someone else’s sheet has its numbers, and nothing to press on them', () => {
    const { container } = draw('mech', mech, { readOnly: true })
    const counters = container.querySelector('.su-counters') as HTMLElement
    expect(counters.textContent).toContain('SP12/12')
    expect(within(counters).queryAllByRole('button')).toHaveLength(0)
    expect(screen.queryByRole('region', { name: 'Actions' })).toBeNull()
  })
})
