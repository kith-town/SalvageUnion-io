/**
 * CrawlerEconomyControl — crawler economy action tests.
 *
 * ADR-007 coverage:
 *   1. Pay Upkeep auto-draws 5× TL Scrap from the pool and credits the
 *      Upgrade Pool in full (p.218).
 *   2. A short pool offers the Deterioration roll instead; the "chosen at
 *      random" Bay damage and SP loss auto-apply, while the 6-10 band only
 *      advises the player to pick a Bay.
 *   3. Upgrade consumes the Upgrade Pool, bumps the Tech Level, and repairs
 *      damaged Bays (p.219); an underfunded pool disables the confirm.
 *   4. The Scrap exchange trades at fixed equal-value rates (p.223).
 *   5. A Damaged Trading Bay blocks trading and the availability roll.
 *
 * Uses the store-injection seam, REAL reference data (crawler-bays +
 * crawler-tech-levels) and an injectable d20 — same pattern as
 * SalvageControl.test.tsx. NO mock.module().
 */

import { describe, expect, mock, spyOn, test } from 'bun:test'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { Crawler } from 'game-domain/schemas/crawler'
import type { Roll } from 'salvageunion-reference/rules'
import { crawlerFixture } from '../../../components/__tests__/fixtures'
import { makeSingleUnitStore } from '../../../components/__tests__/mockEntityStore'
import { LIVE_SHEET_TXN } from '../../../replica/provenance'
import type { ChangeMeta } from '../../../replica/units'
import { CrawlerEconomyControl } from '../CrawlerEconomyControl'

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function makeCrawler(overrides: Partial<Crawler> = {}): Crawler {
  return crawlerFixture({
    id: 'crawler-econ-1',
    name: 'Iron Tortoise',
    techLevel: 2,
    crawlerBays: [{ bayRef: 'trading-bay' }, { bayRef: 'med-bay' }],
    scrapPool: { tl2: 6 },
    upgradePool: 10,
    ...overrides
  })
}

type BayPatch = Partial<NonNullable<Crawler['crawlerBays']>[number]>

function makeStubStore(crawler: Crawler) {
  const update = mock<
    (type: string, id: string, patch: Partial<Crawler>, meta?: ChangeMeta) => Promise<Crawler>
  >(async () => crawler)
  const updateCrawlerBay = mock<
    (
      id: string,
      bayRef: string,
      patch: BayPatch,
      index?: number,
      meta?: ChangeMeta
    ) => Promise<Crawler>
  >(async () => crawler)
  const store = makeSingleUnitStore('crawler', crawler, { update, updateCrawlerBay })
  return { store, update, updateCrawlerBay }
}

/** Returns a Roll that yields the given values in order, ignoring `sides`. */
function seqRoll(...values: number[]): Roll {
  let i = 0
  return () => {
    const v = values[i] ?? values[values.length - 1] ?? 1
    i++
    return v
  }
}

// ---------------------------------------------------------------------------
// Pay Upkeep (p.218)
// ---------------------------------------------------------------------------

describe('CrawlerEconomyControl — Pay Upkeep', () => {
  test('paying draws 5× TL scrap and credits the Upgrade Pool', async () => {
    const crawler = makeCrawler()
    const { store, update } = makeStubStore(crawler)
    render(
      <CrawlerEconomyControl
        crawler={crawler}
        store={store}
        open="upkeep"
        onClose={() => {}}
        rollFor={async () => seqRoll(1)}
      />
    )

    fireEvent.click(screen.getByRole('button', { name: 'Pay Upkeep' }))
    await screen.findByRole('status')

    expect(update).toHaveBeenCalledTimes(1)
    expect(update.mock.calls[0]).toEqual([
      'crawler',
      crawler.id,
      { scrapPool: { tl2: 1 }, upgradePool: 15 },
      LIVE_SHEET_TXN
    ])
    expect(screen.getByRole('status').textContent).toContain('Upgrade Pool now 15 of 30')
  })

  test('a short pool warns and offers the Deterioration roll; random-Bay damage auto-applies', async () => {
    const crawler = makeCrawler({ scrapPool: { tl2: 3 }, currentSP: 10 })
    const { store, update, updateCrawlerBay } = makeStubStore(crawler)
    // Table d20 = 4 (random-bay band), then roll(2 bays) = 2 → index 1 (Med Bay).
    render(
      <CrawlerEconomyControl
        crawler={crawler}
        store={store}
        open="upkeep"
        onClose={() => {}}
        rollFor={async () => seqRoll(4, 2)}
      />
    )

    expect(screen.getByRole('button', { name: 'Pay Upkeep' })).toBeTruthy()
    expect(screen.getByRole('alert').textContent).toContain('2 scrap short')

    fireEvent.click(screen.getByRole('button', { name: 'Roll Deterioration (d20)' }))
    await screen.findByRole('status')

    // No SP loss on 2-5: the one write damages the Bay.
    expect(updateCrawlerBay).not.toHaveBeenCalled()
    expect(update.mock.calls).toEqual([
      [
        'crawler',
        crawler.id,
        { crawlerBays: [{ bayRef: 'trading-bay' }, { bayRef: 'med-bay', condition: 'damaged' }] },
        LIVE_SHEET_TXN
      ]
    ])
    expect(screen.getByRole('status').textContent).toContain('Med Bay is Damaged')
  })

  test('paying from a short pool is advisory: it spends what it has and credits only that', async () => {
    const crawler = makeCrawler({ scrapPool: { tl2: 3 }, upgradePool: 0 })
    const { store, update } = makeStubStore(crawler)
    render(
      <CrawlerEconomyControl
        crawler={crawler}
        store={store}
        open="upkeep"
        onClose={() => {}}
        rollFor={async () => seqRoll(1)}
      />
    )

    fireEvent.click(screen.getByRole('button', { name: 'Pay Upkeep' }))
    await screen.findByRole('status')

    expect(update.mock.calls[0]?.[2]).toEqual({ scrapPool: { tl2: 0 }, upgradePool: 3 })
    expect(screen.getByRole('status').textContent).toContain('Paid 3 of 5 Scrap')
  })

  test('a 1 loses SP and damages a Bay in one write; a refusal applies neither', async () => {
    const crawler = makeCrawler({ scrapPool: {}, currentSP: 10 })
    const { store, update } = makeStubStore(crawler)
    update.mockImplementation(async () => {
      throw new Error('refused')
    })
    const quiet = spyOn(console, 'error').mockImplementation(() => undefined)
    render(
      <CrawlerEconomyControl
        crawler={crawler}
        store={store}
        open="upkeep"
        onClose={() => {}}
        rollFor={async () => seqRoll(1, 1)}
      />
    )

    fireEvent.click(screen.getByRole('button', { name: 'Roll Deterioration (d20)' }))
    await waitFor(() => expect(update).toHaveBeenCalledTimes(1))
    expect(update.mock.calls[0]?.[2]).toEqual({
      currentSP: 5,
      crawlerBays: [{ bayRef: 'trading-bay', condition: 'damaged' }, { bayRef: 'med-bay' }]
    })
    // The dialog never claims an outcome the write did not land.
    expect(screen.queryByRole('status')).toBeNull()
    quiet.mockRestore()
  })

  test('the 11-19 band auto-applies the 5 SP loss', async () => {
    const crawler = makeCrawler({ scrapPool: {}, currentSP: 10 })
    const { store, update, updateCrawlerBay } = makeStubStore(crawler)
    render(
      <CrawlerEconomyControl
        crawler={crawler}
        store={store}
        open="upkeep"
        onClose={() => {}}
        rollFor={async () => seqRoll(15)}
      />
    )

    fireEvent.click(screen.getByRole('button', { name: 'Roll Deterioration (d20)' }))
    await screen.findByRole('status')

    expect(update.mock.calls[0]).toEqual(['crawler', crawler.id, { currentSP: 5 }, LIVE_SHEET_TXN])
    expect(updateCrawlerBay).not.toHaveBeenCalled()
    // The readout is the table's row (p.219), then what was applied.
    expect(screen.getByRole('status').textContent).toContain(
      'Deterioration 15: Your Union Crawler loses 5 Structure Points. SP now 5.'
    )
  })

  test('the 6-10 band only advises the player to choose a Bay (ADR-007)', async () => {
    const crawler = makeCrawler({ scrapPool: {}, currentSP: 10 })
    const { store, update, updateCrawlerBay } = makeStubStore(crawler)
    render(
      <CrawlerEconomyControl
        crawler={crawler}
        store={store}
        open="upkeep"
        onClose={() => {}}
        rollFor={async () => seqRoll(7)}
      />
    )

    fireEvent.click(screen.getByRole('button', { name: 'Roll Deterioration (d20)' }))
    await screen.findByText(/Choose a Bay and mark it Damaged/)

    expect(update).not.toHaveBeenCalled()
    expect(updateCrawlerBay).not.toHaveBeenCalled()
  })
})

// ---------------------------------------------------------------------------
// Upgrade Crawler (p.218-219)
// ---------------------------------------------------------------------------

describe('CrawlerEconomyControl — Upgrade Crawler', () => {
  test('upgrading consumes the pool, bumps the TL and repairs damaged Bays', async () => {
    const crawler = makeCrawler({
      upgradePool: 32,
      crawlerBays: [{ bayRef: 'trading-bay', condition: 'damaged' }, { bayRef: 'med-bay' }]
    })
    const { store, update } = makeStubStore(crawler)
    const onClose = mock(() => {})
    render(
      <CrawlerEconomyControl crawler={crawler} store={store} open="upgrade" onClose={onClose} />
    )

    fireEvent.click(screen.getByRole('button', { name: 'Upgrade to Tech 3' }))
    await Promise.resolve()

    expect(update).toHaveBeenCalledTimes(1)
    expect(update.mock.calls[0]).toEqual([
      'crawler',
      crawler.id,
      {
        techLevel: 3,
        upgradePool: 2,
        crawlerBays: [
          { bayRef: 'trading-bay', condition: 'intact' },
          { bayRef: 'med-bay', condition: 'intact' }
        ]
      },
      LIVE_SHEET_TXN
    ])
    expect(onClose).toHaveBeenCalled()
  })

  test('an underfunded Upgrade Pool disables the confirm', () => {
    const crawler = makeCrawler({ upgradePool: 10 })
    const { store } = makeStubStore(crawler)
    render(
      <CrawlerEconomyControl crawler={crawler} store={store} open="upgrade" onClose={() => {}} />
    )

    const confirm = screen.getByRole('button', { name: 'Upgrade to Tech 3' })
    expect((confirm as HTMLButtonElement).disabled).toBe(true)
    expect(screen.getByRole('alert').textContent).toContain('20 short')
  })

  test('contributing moves pool scrap into the Upgrade Pool', async () => {
    const crawler = makeCrawler({ upgradePool: 10, scrapPool: { tl2: 6 } })
    const { store, update } = makeStubStore(crawler)
    render(
      <CrawlerEconomyControl crawler={crawler} store={store} open="upgrade" onClose={() => {}} />
    )

    fireEvent.click(screen.getByRole('button', { name: 'Add to Upgrade Pool' }))
    await Promise.resolve()

    expect(update.mock.calls[0]).toEqual([
      'crawler',
      crawler.id,
      { scrapPool: { tl2: 5 }, upgradePool: 11 },
      LIVE_SHEET_TXN
    ])
  })
})

// ---------------------------------------------------------------------------
// Trading Bay (p.223)
// ---------------------------------------------------------------------------

describe('CrawlerEconomyControl — Trading Bay', () => {
  test('trades scrap at the fixed equal-value rate (4× T1 → 1× T4)', async () => {
    const crawler = makeCrawler({ scrapPool: { tl1: 5 } })
    const { store, update } = makeStubStore(crawler)
    render(
      <CrawlerEconomyControl crawler={crawler} store={store} open="trade" onClose={() => {}} />
    )

    fireEvent.change(screen.getByLabelText('To'), { target: { value: '4' } })
    expect(screen.getByTestId('trade-preview').textContent).toBe('4× T1 → 1× T4')

    fireEvent.click(screen.getByRole('button', { name: 'Make the trade' }))
    await screen.findByRole('status')

    expect(update.mock.calls[0]).toEqual([
      'crawler',
      crawler.id,
      { scrapPool: { tl1: 1, tl4: 1 } },
      LIVE_SHEET_TXN
    ])
  })

  test('the availability roll reports the band and the TL+1 source', async () => {
    const crawler = makeCrawler()
    const { store, update } = makeStubStore(crawler)
    render(
      <CrawlerEconomyControl
        crawler={crawler}
        store={store}
        open="trade"
        onClose={() => {}}
        rollFor={async () => seqRoll(20)}
      />
    )

    fireEvent.click(screen.getByRole('button', { name: 'Roll Availability (d20)' }))
    const status = await screen.findByRole('status')

    expect(status.textContent).toContain('Rolled 20')
    expect(status.textContent).toContain('An Intact Mech Chassis is available for trade.')
    expect(status.textContent).toContain('(Tech 3)')
    expect(update).not.toHaveBeenCalled() // informational — buying stays manual
  })

  test('a Damaged Trading Bay blocks both trading and the roll', () => {
    const crawler = makeCrawler({
      crawlerBays: [{ bayRef: 'trading-bay', condition: 'damaged' }, { bayRef: 'med-bay' }]
    })
    const { store } = makeStubStore(crawler)
    render(
      <CrawlerEconomyControl crawler={crawler} store={store} open="trade" onClose={() => {}} />
    )

    expect(screen.getByRole('alert').textContent).toContain('Trading Bay is Damaged')
    expect(screen.queryByRole('button', { name: 'Make the trade' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Roll Availability (d20)' })).toBeNull()
  })
})
