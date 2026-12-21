/**
 * CrawlerSheet — crawler-bay choice persistence tests (Slice B).
 *
 * Mirrors PilotSheet-equipment-choices.test.tsx for the crawler-bay surface.
 * Some SRD crawler bays carry `choices` (e.g. the Armament Bay's "Armament Bay
 * Weapons System" permanent pick). CrawlerSheet renders each installed bay via
 * CrawlerBayCard → ReferenceEntityCard with controlled selections wired to
 * the crawler's `bayChoices` map (keyed by the bay's `bayRef`).
 *
 * Asserts that:
 *   1. A choice-bearing bay renders its choice group + option cards.
 *   2. Toggling a choice persists to bayChoices[bayRef][choiceId] without
 *      clobbering sibling bays' choices.
 *   3. Persisted selections render as already-chosen (aria-pressed).
 *   4. readOnly snapshot renders persisted selections from the crawler prop even
 *      when the store has no entity.
 *   5. readOnly: choice cards render but toggling does not call store.update.
 *
 * Uses the store-injection seam + a patched CrawlerBays.all that returns a bay
 * fixture carrying an `options` source (the real Armament Bay choice resolves a
 * `systems` schema whose option set is empty in the dataset, so a synthetic
 * fixture exercises the toggle path while keeping the persistence wiring real).
 * NO mock.module().
 */

import { afterEach, describe, expect, mock, test } from 'bun:test'
import { act, fireEvent, render, screen } from '@testing-library/react'
import type { Crawler } from 'game-domain/schemas/crawler'
import type { RefCrawlerBay } from 'salvageunion-reference'
import { patchModelRows } from '../../../../test/patchModel'
import { expandCards } from '../../../components/__tests__/expandCards'
import { FIXTURE_NOW } from '../../../components/__tests__/fixtures'
import {
  makeEntityStoreMock,
  makeSingleUnitStore
} from '../../../components/__tests__/mockEntityStore'
import { LIVE_SHEET_MANUAL } from '../../../replica/provenance'
import { CrawlerSheet } from '../CrawlerSheet'

// ---------------------------------------------------------------------------
// Constants — synthetic choice-bearing bay. The choice is an exclusive
// (single-select) enum choice with two options rendered as toggle buttons.
// ---------------------------------------------------------------------------

const BAY_REF = 'armament-bay'
const CHOICE_ID = 'bay-weapon-choice-1'

const MOCK_BAYS: Array<RefCrawlerBay & { schemaName: string }> = [
  {
    id: BAY_REF,
    name: 'Armament Bay',
    schemaName: 'crawler-bays',
    source: 'Salvage Union Workshop Manual',
    page: 1,
    blackMarket: false,
    npc: { position: 'Gunny', hitPoints: 4 },
    choices: [
      {
        id: CHOICE_ID,
        name: 'Armament Bay Weapons System',
        source: {
          kind: 'options',
          options: [
            { value: 'Autocannon', label: 'Autocannon' },
            { value: 'Missile Pod', label: 'Missile Pod' }
          ]
        },
        content: [{ type: 'paragraph', value: 'Choose a Weapons System.' }]
      }
    ]
  }
]

async function patchCrawlerBays(): Promise<() => void> {
  const { SalvageUnionReference } = await import('salvageunion-reference')
  return patchModelRows(SalvageUnionReference.CrawlerBays, MOCK_BAYS)
}

// ---------------------------------------------------------------------------
// Store stubs — mutable backing entity so get() returns fresh state after update.
// ---------------------------------------------------------------------------

function makeCrawlerStubStore(initial: Crawler, updateSpy?: ReturnType<typeof mock>) {
  let current = initial
  const updateMock =
    updateSpy ??
    mock(async (_type: string, _id: string, patch: Partial<Crawler>) => {
      current = { ...current, ...patch }
      return current
    })

  const store = makeSingleUnitStore('crawler', () => current, { update: updateMock })
  return { store, updateMock }
}

// Empty store — get() always returns null, mirroring a share-link viewer who
// does NOT own the snapshot's crawler locally. Proves selections come from the
// crawler prop, not the live store.
function makeEmptyStore() {
  const updateMock = mock(async () => {
    throw new Error('update should not be called in read-only snapshot')
  })
  const store = makeEntityStoreMock({
    hydrated: { pilots: false, mechs: false, crawlers: true, npcs: true, softLinks: false },
    hydrate: mock(async () => {}),
    list: mock(() => []),
    get: mock(() => null),
    create: mock(async () => null),
    update: updateMock,
    delete: mock(async () => {})
  })
  return { store, updateMock }
}

// ---------------------------------------------------------------------------
// Fixture
// ---------------------------------------------------------------------------

function makeCrawler(overrides?: Partial<Crawler>): Crawler {
  return {
    id: 'crawler-bay-choices-1',
    schemaVersion: 1,
    name: 'Iron Tortoise',
    techLevel: 2,
    crawlerBays: [{ bayRef: BAY_REF }],
    systems: [],
    currentSP: 25,
    createdAt: FIXTURE_NOW,
    updatedAt: FIXTURE_NOW,
    ...overrides
  }
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('CrawlerSheet — bay choice cards (Slice B)', () => {
  let restore: () => void
  afterEach(() => {
    restore?.()
  })

  test('renders choice option cards for a choice-bearing bay', async () => {
    restore = await patchCrawlerBays()
    const crawler = makeCrawler()
    const { store } = makeCrawlerStubStore(crawler)
    render(<CrawlerSheet crawler={crawler} store={store} />)
    expandCards()

    expect(screen.getByRole('button', { name: /Autocannon/i })).toBeTruthy()
    expect(screen.getByRole('button', { name: /Missile Pod/i })).toBeTruthy()
  })

  test('toggling a choice persists to bayChoices[bayRef][choiceId]', async () => {
    restore = await patchCrawlerBays()
    const crawler = makeCrawler()
    const { store, updateMock } = makeCrawlerStubStore(crawler)
    render(<CrawlerSheet crawler={crawler} store={store} />)
    expandCards()

    const autocannon = screen.getByRole('button', { name: /Autocannon/i })
    await act(async () => {
      fireEvent.click(autocannon)
    })

    expect(updateMock).toHaveBeenCalledWith(
      'crawler',
      crawler.id,
      {
        bayChoices: {
          [BAY_REF]: { [CHOICE_ID]: ['Autocannon'] }
        }
      },
      LIVE_SHEET_MANUAL
    )
  })

  test('toggling does not clobber a sibling bay choice', async () => {
    restore = await patchCrawlerBays()
    const crawler = makeCrawler({
      bayChoices: {
        'other-bay': { 'other-choice': ['Preserved'] }
      }
    })
    const { store, updateMock } = makeCrawlerStubStore(crawler)
    render(<CrawlerSheet crawler={crawler} store={store} />)
    expandCards()

    const autocannon = screen.getByRole('button', { name: /Autocannon/i })
    await act(async () => {
      fireEvent.click(autocannon)
    })

    expect(updateMock).toHaveBeenCalledWith(
      'crawler',
      crawler.id,
      {
        bayChoices: {
          'other-bay': { 'other-choice': ['Preserved'] },
          [BAY_REF]: { [CHOICE_ID]: ['Autocannon'] }
        }
      },
      LIVE_SHEET_MANUAL
    )
  })

  test('persisted selection renders as chosen (aria-pressed)', async () => {
    restore = await patchCrawlerBays()
    const crawler = makeCrawler({
      bayChoices: { [BAY_REF]: { [CHOICE_ID]: ['Missile Pod'] } }
    })
    const { store } = makeCrawlerStubStore(crawler)
    render(<CrawlerSheet crawler={crawler} store={store} />)
    expandCards()

    const missile = screen.getByRole('button', { name: /Missile Pod/i })
    expect(missile.getAttribute('aria-pressed')).toBe('true')

    const autocannon = screen.getByRole('button', { name: /Autocannon/i })
    expect(autocannon.getAttribute('aria-pressed')).toBe('false')
  })

  test('readOnly snapshot: persisted selection renders from the crawler prop even when the store has no entity', async () => {
    restore = await patchCrawlerBays()
    const crawler = makeCrawler({
      bayChoices: { [BAY_REF]: { [CHOICE_ID]: ['Missile Pod'] } }
    })
    const { store } = makeEmptyStore()
    render(<CrawlerSheet crawler={crawler} store={store} readOnly />)
    expandCards()

    // Read-only inside the bay card (level 2, N1): each option is a Slab over
    // its text, not a button, and only the persisted pick is ringed, "Chosen"
    // to a screen reader alone (hard rule R15: level 2 is never sealed).
    expect(screen.queryByRole('button', { name: /Missile Pod|Autocannon/i })).toBeNull()
    const mark = screen.getByText('Chosen')
    expect(mark.className).toBe('su-sr-only')
    expect((mark.closest('section') as HTMLElement | null)?.style.boxShadow).toBe(
      '0 0 0 3px var(--color-ink)'
    )
    expect(mark.closest('section')?.textContent).toContain('Missile Pod')
    expect(screen.getAllByText('Chosen')).toHaveLength(1)
    expect(screen.getByText(/Autocannon/)).toBeTruthy()
  })

  test('readOnly: an unmade pick draws no choice cards, so there is nothing to toggle', async () => {
    restore = await patchCrawlerBays()
    const crawler = makeCrawler()
    const { store, updateMock } = makeCrawlerStubStore(crawler)
    render(<CrawlerSheet crawler={crawler} store={store} readOnly />)
    expandCards()

    expect(screen.queryByRole('button', { name: /Autocannon/i })).toBeNull()
    expect(updateMock).not.toHaveBeenCalled()
  })
})
