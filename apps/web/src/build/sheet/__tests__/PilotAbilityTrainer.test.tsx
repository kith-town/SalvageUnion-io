/**
 * The ability trainer (r7 D5, SB7-12; Core Book p.224): what the Pilot can
 * learn now comes first, by tier; the rest wait under "Not yet", each row
 * saying why beside its price, and still addable for house rules.
 */

import { beforeAll, expect, mock, test } from 'bun:test'
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import type { Pilot } from 'game-domain/schemas/pilot'
import { FIXTURE_NOW } from '../../../components/__tests__/fixtures'
import { hydrateStores } from '../../../components/__tests__/hydrateStores'
import { makeSingleUnitStore } from '../../../components/__tests__/mockEntityStore'
import { ToasterMount } from '../../../components/index'
import { PilotAbilityTrainer } from '../PilotAbilityTrainer'

beforeAll(hydrateStores)

const pilot: Pilot = {
  id: 'pilot-tr-1',
  schemaVersion: 1,
  name: 'Mara',
  callsign: 'Mara',
  classRef: 'scavenger',
  abilities: ['talk-shop'],
  equipment: [],
  motto: '',
  keepsake: '',
  appearance: '',
  background: '',
  conditions: [],
  currentHP: 10,
  currentAP: 5,
  trainingPoints: 1,
  createdAt: FIXTURE_NOW,
  updatedAt: FIXTURE_NOW
}

test('what can be learned now comes first; the rest wait under Not yet, each with why', () => {
  render(
    <PilotAbilityTrainer
      pilot={pilot}
      onClose={() => undefined}
      store={makeSingleUnitStore('pilot', pilot)}
    />
  )
  const dialog = screen.getByRole('dialog')
  const later = within(dialog).getByRole('region', { name: 'Not yet' })
  // Each one waiting says why, beside its price, and keeps its +.
  expect(within(later).getAllByText(/first · TP|Needs 6 Core|Short of TP/).length).toBeGreaterThan(
    0
  )
  expect(within(later).getAllByRole('button', { name: /^Add / }).length).toBeGreaterThan(0)
  // The list above it holds no Advanced or Legendary ability for a one-ability Pilot.
  const list = dialog.querySelector('.su-searcher__list') as HTMLElement
  expect(within(list).queryByText(/Needs 6 Core/)).toBeNull()
  expect(within(list).getAllByText('TP').length).toBeGreaterThan(0)
})

// r8 D4 (SB8-13): at 0 TP Spend TP's + learned a "Short of TP" ability for free.
test('Spend TP refuses what the Pilot cannot afford: its + is off, the sheet’s stays free', () => {
  const broke: Pilot = { ...pilot, trainingPoints: 0 }
  const shortRows = (dialog: HTMLElement) =>
    [...dialog.querySelectorAll<HTMLElement>('.su-searcher__item')].filter(row =>
      row.textContent?.includes('Short of TP')
    )
  const view = render(
    <PilotAbilityTrainer
      pilot={broke}
      onClose={() => undefined}
      store={makeSingleUnitStore('pilot', broke)}
      spendOnly
    />
  )
  const rows = shortRows(screen.getByRole('dialog'))
  expect(rows.length).toBeGreaterThan(0)
  for (const row of rows)
    expect(within(row).getByRole('button', { name: /^Add / })).toHaveProperty('disabled', true)
  // The house rule is the Page's rule-breaking add, labelled as such.
  fireEvent.click(rows[0]?.querySelector('[data-searcher-open]') as HTMLElement)
  const bar = within(screen.getByRole('group', { name: / actions$/ }))
  expect(bar.getByRole('button', { name: 'Add anyway (rule breaking)' })).toHaveProperty(
    'disabled',
    false
  )
  view.unmount()
  // The sheet's own Manage Abilities is Free Edit: its + still adds (surfaces §1).
  render(
    <PilotAbilityTrainer
      pilot={broke}
      onClose={() => undefined}
      store={makeSingleUnitStore('pilot', broke)}
    />
  )
  for (const row of shortRows(screen.getByRole('dialog')))
    expect(within(row).getByRole('button', { name: /^Add / })).toHaveProperty('disabled', false)
})

test('a Starter Set Pilot, whose class is stored by slug, is offered its own trees alone', () => {
  const starter: Pilot = { ...pilot, classRef: 'engineer', abilities: [] }
  render(
    <PilotAbilityTrainer
      pilot={starter}
      onClose={() => undefined}
      store={makeSingleUnitStore('pilot', starter)}
    />
  )
  const dialog = within(screen.getByRole('dialog'))
  expect(dialog.getAllByText('Jury Rig').length).toBeGreaterThan(0)
  expect(dialog.queryByText('Bionic Senses')).toBeNull()
  expect(dialog.queryByText(/Closed tree/)).toBeNull()
})

test("a Hybrid's closed trees wait last under Not yet, saying so", () => {
  const hybrid: Pilot = {
    ...pilot,
    classRef: 'fabricator',
    abilities: ['jury-rig'],
    trainingPoints: 9
  }
  render(
    <PilotAbilityTrainer
      pilot={hybrid}
      onClose={() => undefined}
      store={makeSingleUnitStore('pilot', hybrid)}
    />
  )
  const later = within(screen.getByRole('dialog')).getByRole('region', { name: 'Not yet' })
  const closed = [...later.querySelectorAll('.su-searcher__item')].map(row =>
    /Closed tree/.test(row.textContent ?? '')
  )
  expect(closed).toContain(true)
  expect(closed.indexOf(true)).toBe(closed.lastIndexOf(false) + 1)
})

test('an ability from a closed tree is refused in Spend TP, and said as rule breaking on the sheet', async () => {
  const engineer: Pilot = {
    ...pilot,
    classRef: 'fabricator',
    abilities: ['bionic-senses'],
    trainingPoints: 9
  }
  const closedAdd = () => {
    const row = [
      ...screen.getByRole('dialog').querySelectorAll<HTMLElement>('.su-searcher__item')
    ].find(item => item.textContent?.includes('Closed tree'))
    return within(row as HTMLElement).getByRole('button', { name: /^Add / })
  }
  const trainer = (spendOnly: boolean) => (
    <>
      <PilotAbilityTrainer
        pilot={engineer}
        onClose={() => undefined}
        store={makeSingleUnitStore('pilot', engineer, { update: mock(async () => engineer) })}
        spendOnly={spendOnly}
      />
      <ToasterMount />
    </>
  )
  const view = render(trainer(true))
  expect(closedAdd()).toHaveProperty('disabled', true)
  view.unmount()
  render(trainer(false))
  await act(async () => {
    fireEvent.click(closedAdd())
  })
  expect(await screen.findByText(/^Saved, rule breaking: A closed tree/)).toBeTruthy()
})
