/**
 * CrawlerSheet, read: the dash for a crawler with a type, a weapon, a hold and
 * exotic scrap. Its weapons read as a table, its type's abilities in full with
 * the type's crew lead, its stored lots and exotic resources under Storage,
 * and what was written about it beside its numbers.
 */

import { describe, expect, test } from 'bun:test'
import { render, screen, within } from '@testing-library/react'
import { makeUnitLot } from 'game-domain/schemas/cargoLot'
import { crawlerFixture } from '../../../components/__tests__/fixtures'
import { makeSingleUnitStore } from '../../../components/__tests__/mockEntityStore'
import { CrawlerSheet } from '../CrawlerSheet'
import { onTab, ruleCard } from './sheetTabs'

const crawler = crawlerFixture({
  id: 'crawler-read-1',
  name: 'Tenacity',
  techLevel: 2,
  type: 'battle',
  typeNpc: { npcName: 'Old Brann' },
  bayChoices: {},
  systems: ['120mm-cannon'],
  description: 'Patched hull, proud crew.',
  scrapPool: { tl1: 4, chimerium: 2 },
  cargoLots: [makeUnitLot('Sealed Crate', { units: 1 })],
  crawlerBays: [{ bayRef: 'pilot-bay' }]
})

describe('CrawlerSheet, read', () => {
  test('weapons, the type’s crew, the hold and the Scrap each have their place', () => {
    const body = (
      <CrawlerSheet crawler={crawler} store={makeSingleUnitStore('crawler', crawler)} readOnly />
    )
    const { rerender } = render(onTab('sheet', body))

    expect(ruleCard('120mm Cannon').textContent).toContain('Damage 6 SP')
    expect(ruleCard('Old Brann')).toBeTruthy()
    expect(screen.queryByText('Sealed Crate')).toBeNull()

    rerender(onTab('cargo', body))
    const stored = screen.getByRole('table', { name: /Stored/ })
    expect(within(stored).getByText('Sealed Crate')).toBeTruthy()
    expect(screen.getAllByText(/Chimerium/).length).toBeGreaterThan(0)

    // What was written about it is Story's (`Sheet-pages.test.tsx`).
    expect(screen.queryByText('Patched hull, proud crew.')).toBeNull()
  })
})
