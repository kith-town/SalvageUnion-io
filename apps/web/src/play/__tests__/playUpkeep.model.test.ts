/**
 * Paying a Downtime's Upkeep from Play (`playUpkeep.model.ts`): the draw is
 * the run's one Upkeep op, and the words say only what landed.
 */
import { describe, expect, test } from 'bun:test'
import { crawlerFixture } from '../../components/__tests__/fixtures'
import { payDowntimeUpkeep, rollDeterioration, upkeepOpen, upkeepShort } from '../playUpkeep.model'

const crawler = crawlerFixture({
  id: 'c',
  name: 'Tenacity',
  techLevel: 2,
  scrapPool: { tl2: 7 },
  upgradePool: 0
})

const store = { get: () => crawler } as never

describe('payDowntimeUpkeep', () => {
  test('sends the Scrap as the Upkeep op on the crawler', async () => {
    const sent: unknown[] = []
    const paid = await payDowntimeUpkeep({
      crawler,
      store,
      claim: async (...args) => {
        sent.push(args)
        return 'made'
      }
    })
    expect(sent).toEqual([['upkeep', 'c', { scrapPool: { tl2: 2 }, upgradePool: 5 }]])
    expect(paid).toEqual({ said: 'Paid the Upkeep. Upgrade Pool now 5.', settled: true })
  })

  test('an upgrade landed since the press: paid at the Tech Level it has now', async () => {
    const risen = crawlerFixture({ ...crawler, techLevel: 3, scrapPool: { tl2: 20, tl3: 6 } })
    const sent: unknown[] = []
    await payDowntimeUpkeep({
      crawler,
      store: { get: () => risen } as never,
      claim: async (...args) => {
        sent.push(args)
        return 'made'
      }
    })
    expect(sent).toMatchObject([['upkeep', 'c', { scrapPool: { tl2: 20, tl3: 1 } }]])
  })

  // r4 A7 (LG4-12): an empty pool was marked Paid.
  test('a pool too small pays nothing, claims nothing, and says by how much with the book’s page', async () => {
    const poor = crawlerFixture({ ...crawler, scrapPool: { tl2: 2 } })
    const sent: unknown[] = []
    const paid = await payDowntimeUpkeep({
      crawler: poor,
      store: { get: () => poor } as never,
      claim: async (...args) => {
        sent.push(args)
        return 'made'
      }
    })
    expect(sent).toEqual([])
    expect(paid.settled).toBe(false)
    expect(paid.said).toBe(
      'Not paid: the pool is 3 short of 5 Scrap of Tech 2 or higher. Unpaid Upkeep: Workshop Manual · pp.218-219.'
    )
    expect(upkeepShort(poor)).toBe(3)
    expect(upkeepShort(crawler)).toBe(0)
  })

  test('an Upkeep already paid says so', async () => {
    const paid = await payDowntimeUpkeep({ crawler, store, claim: async () => 'already' as const })
    expect(paid).toEqual({ said: 'Upkeep is already paid this Downtime.', settled: true })
  })

  test('a payment refused or never sent is not called paid', async () => {
    for (const answer of ['unheard', 'unsent'] as const)
      expect(await payDowntimeUpkeep({ crawler, store, claim: async () => answer })).toEqual({
        said: null,
        settled: false
      })
  })

  test('no crawler, nothing to pay', async () => {
    expect(await payDowntimeUpkeep({ crawler: null, store, claim: async () => 'made' })).toEqual({
      said: null,
      settled: true
    })
  })
})

describe('rollDeterioration (p.219)', () => {
  const hurt = crawlerFixture({
    ...crawler,
    currentSP: 10,
    scrapPool: {},
    crawlerBays: [{ bayRef: 'med-bay' }, { bayRef: 'trading-bay' }]
  })
  let run = 0
  const roll = async (values: number[], claimed = true, unit = hurt, runId = `run-${run++}`) => {
    const sent: unknown[] = []
    const rolled = await rollDeterioration({
      crawler: unit,
      runId,
      store: { get: () => unit } as never,
      claim: async (...args) => {
        sent.push(args)
        return claimed ? 'made' : 'already'
      },
      rollFor: async () => () => values.shift() ?? 1
    })
    return { sent, rolled }
  }

  test('a 1 sends the SP loss and the random Bay as one op', async () => {
    const { sent, rolled } = await roll([1, 2])
    expect(sent).toEqual([
      [
        'deterioration',
        'c',
        {
          currentSP: 5,
          crawlerBays: [{ bayRef: 'med-bay' }, { bayRef: 'trading-bay', condition: 'damaged' }]
        }
      ]
    ])
    expect(rolled).toContain('Trading Bay is Damaged')
  })

  test('a 6-10 changes nothing and leaves the Bay to pick', async () => {
    const { sent, rolled } = await roll([7])
    // With the Bays as they stood, so the room knows which were Damaged before it.
    expect(sent).toEqual([['deterioration-bay', 'c', { crawlerBays: hurt.crawlerBays }]])
    expect(rolled).not.toBeNull()
    // Every Bay Damaged already: there is none to pick.
    const wrecked = { ...hurt, crawlerBays: [{ bayRef: 'med-bay', condition: 'damaged' as const }] }
    expect((await roll([7], true, wrecked)).sent).toEqual([['deterioration', 'c', {}]])
  })

  test('a pool that pays by the time the dice are in owes no roll', async () => {
    const { sent, rolled } = await roll([1, 2], true, { ...hurt, scrapPool: { tl1: 30, tl2: 30 } })
    expect(sent).toEqual([])
    expect(rolled).toBeNull()
  })

  test('an Engineering crawler’s free Scrap still comes (p.216); a settled Upkeep rolls nothing', async () => {
    const { sent } = await roll([20], true, { ...hurt, type: 'engineering' })
    expect(sent).toEqual([['deterioration', 'c', { upgradePool: 2 }]])
    expect((await roll([20], false)).rolled).toBeNull()
  })
})

test('a roll the room did not take is sent again as it fell, never rolled better (p.219)', async () => {
  const unit = crawlerFixture({
    ...crawler,
    currentSP: 10,
    scrapPool: {},
    crawlerBays: [{ bayRef: 'med-bay' }]
  })
  const rolls = [12, 20]
  const sent: unknown[] = []
  let up = false
  const press = () =>
    rollDeterioration({
      crawler: unit,
      runId: 'dropped',
      store: { get: () => unit } as never,
      claim: async (...args) => {
        sent.push(args)
        return up ? 'made' : 'unheard'
      },
      rollFor: async () => () => rolls.shift() ?? 1
    })
  expect(await press()).toBeNull()
  up = true
  expect(await press()).not.toBeNull()
  expect(rolls).toEqual([20])
  expect(sent[1]).toEqual(sent[0])
})

describe('upkeepOpen: what still holds the step (r7 D3)', () => {
  const paid = { upkeepSpent: true }
  const broke = crawlerFixture({ ...crawler, scrapPool: { tl1: 9 }, currentSP: 1 })

  test('unpaid Upkeep, a Deterioration roll to read, an upgrade within reach, or Scrap to spend', () => {
    expect(upkeepOpen(broke, { upkeepSpent: false })).toBe(true)
    expect(upkeepOpen(broke, { ...paid, deteriorated: true })).toBe(true)
    expect(upkeepOpen({ ...broke, upgradePool: 30 }, paid)).toBe(true)
    expect(upkeepOpen(crawler, paid)).toBe(true)
  })

  test('nothing the pool can pay for lets it go; so does a whole Tech 6 crawler', () => {
    expect(upkeepOpen(broke, paid)).toBe(false)
    const top = crawlerFixture({ ...crawler, techLevel: 6, scrapPool: { tl6: 4 } })
    expect(upkeepOpen(top, paid)).toBe(false)
    const damaged = { ...top, crawlerBays: [{ bayRef: 'med-bay', condition: 'damaged' as const }] }
    expect(upkeepOpen(damaged, paid)).toBe(false)
    expect(upkeepOpen({ ...damaged, scrapPool: { tl6: 5 } }, paid)).toBe(true)
  })
})
