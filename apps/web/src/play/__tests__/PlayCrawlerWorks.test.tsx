/**
 * The Upkeep step's crawler jobs (`PlayCrawlerWorks`) against a store that
 * writes back: one change at a time, an Undo that takes back only its own
 * change, a Bay that stays owed until the room has it, and the Research
 * Engineer's one craft (`CraftingBay`).
 */

import { afterEach, describe, expect, mock, test } from 'bun:test'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { Crawler } from 'game-domain/schemas/crawler'
import { useState } from 'react'
import { crawlerFixture, mechFixture } from '../../components/__tests__/fixtures'
import { makeEntityStoreMock } from '../../components/__tests__/mockEntityStore'
import { ToasterMount, toast } from '../../components/index'
import { loadoutTurn, writeInTurn } from '../../lib/writeInTurn'
import { WritesBlockedOffline } from '../../replica/sync'
import { waresAt } from '../craftTrade.model'
import { CraftingBay, TradeStepBay } from '../PlayDowntimeCraftTrade'
import type { PlayStore } from '../play.model'
import type { ClaimAnswer, DowntimeView, PlayDowntime } from '../situation.model'
import { clearTradeRolls, useResearchBack, useTradeRolls } from '../tradeRoll.model'
import type { PlayActions } from '../usePlayActions'

const { PlayCrawlerWorks } = await import('../PlayCrawlerWorks')

afterEach(() => {
  toast.dismiss()
  cleanup()
  clearTradeRolls()
})

const SETTLED: DowntimeView = {
  running: true,
  stepIndex: 1,
  completedBy: [],
  upkeepSpent: true,
  members: [],
  runId: 'run'
}

const TWO_DOWN = crawlerFixture({
  id: 'c',
  name: 'Tenacity',
  techLevel: 2,
  scrapPool: { tl2: 10 },
  crawlerBays: [
    { bayRef: 'med-bay', condition: 'damaged' },
    { bayRef: 'mech-bay', condition: 'damaged' }
  ]
})

/** A crawler that takes its writes; `answer` holds one back until it is let go. */
function live(start: Crawler, answer: () => Promise<void> = async () => {}) {
  const held = { crawler: start }
  const redraw: { now: () => void } = { now: () => {} }
  const write = (patch: object) => {
    held.crawler = { ...held.crawler, ...patch }
    redraw.now()
  }
  const store = makeEntityStoreMock({
    get: () => held.crawler,
    update: async (_type, _id, patch) => {
      await answer()
      write(patch)
      return held.crawler
    },
    transfer: async ops => {
      await answer()
      for (const u of ops.updates ?? []) write(u.patch)
    }
  }).getState() as PlayStore
  return { held, redraw, store, write }
}

function Works({
  at,
  view = SETTLED,
  claim = async () => 'made',
  rollFor = async () => () => 7
}: {
  at: ReturnType<typeof live>
  view?: DowntimeView
  claim?: PlayDowntime['claim']
  rollFor?: PlayActions['rollFor']
}) {
  const [, draw] = useState(0)
  at.redraw.now = () => draw(n => n + 1)
  return (
    <>
      <ToasterMount />
      <PlayCrawlerWorks
        crawler={at.held.crawler}
        store={at.store}
        rollFor={rollFor}
        downtime={{ downtime: view, claim }}
        canWrite
      />
    </>
  )
}

const click = (name: string | RegExp, nth = 0) =>
  act(async () => {
    const button = screen.getAllByRole('button', { name })[nth]
    if (button === undefined) throw new Error(`no button ${name}`)
    fireEvent.click(button)
  })

describe('repairs in the Upkeep step (p.220)', () => {
  test('while one repair is on its way the next press is off, so both are paid for', async () => {
    let letGo = () => {}
    const at = live(TWO_DOWN, () => new Promise(done => (letGo = done)))
    render(<Works at={at} />)
    await click(/^Repair/)
    const other = screen.getAllByRole('button', { name: /^Repair/ })[1] as HTMLButtonElement
    expect(other.disabled).toBe(true)
    await act(async () => letGo())
    await click(/^Repair/)
    await act(async () => letGo())
    expect(at.held.crawler.scrapPool).toEqual({ tl2: 0 })
    expect(at.held.crawler.crawlerBays?.map(b => b.condition)).toEqual(['intact', 'intact'])
  })

  test('Scrap spent elsewhere since the screen drew: no Bay is repaired for less', async () => {
    const at = live(TWO_DOWN)
    render(<Works at={at} />)
    at.held.crawler = { ...at.held.crawler, scrapPool: { tl2: 3 } }
    await click(/^Repair/)
    expect(at.held.crawler.scrapPool).toEqual({ tl2: 3 })
    expect(at.held.crawler.crawlerBays?.[0]?.condition).toBe('damaged')
  })

  test('Undo takes back its own repair, and leaves Scrap spent and gained since', async () => {
    const at = live(TWO_DOWN)
    render(<Works at={at} />)
    await click(/^Repair/)
    await act(async () => at.write({ scrapPool: { tl1: 4, tl2: 2 }, upgradePool: 3 }))
    await click('Undo')
    expect(at.held.crawler).toMatchObject({ scrapPool: { tl1: 4, tl2: 7 }, upgradePool: 3 })
    expect(at.held.crawler.crawlerBays?.[0]?.condition).toBe('damaged')
  })

  test('Undo of a repair that damage has used up hands no Scrap back', async () => {
    const at = live(TWO_DOWN)
    render(<Works at={at} />)
    await click(/^Repair/)
    await act(async () => at.write({ crawlerBays: TWO_DOWN.crawlerBays }))
    await click('Undo')
    expect(at.held.crawler.scrapPool).toEqual({ tl2: 5 })
    expect(screen.getByText(/has used up that repair/)).toBeTruthy()

    await act(async () => at.write({ currentSP: 0 }))
    await click(/^Restore/)
    expect(at.held.crawler).toMatchObject({ currentSP: 1, scrapPool: { tl2: 4 } })
    await act(async () => at.write({ currentSP: 0 }))
    await click('Undo')
    expect(at.held.crawler).toMatchObject({ currentSP: 0, scrapPool: { tl2: 4 } })
  })

  test('Undo of SP restored takes it off what damage left, while there is enough', async () => {
    const at = live({ ...TWO_DOWN, currentSP: 5 })
    render(<Works at={at} />)
    await click(/^Restore/)
    await act(async () => at.write({ currentSP: 3 }))
    await click('Undo')
    expect(at.held.crawler).toMatchObject({ currentSP: 2, scrapPool: { tl2: 10 } })
  })

  test('an Undo on its way holds the next repair, which pays from the pool it leaves', async () => {
    const waits: (() => void)[] = []
    const at = live(TWO_DOWN, () => new Promise(done => waits.push(done)))
    render(<Works at={at} />)
    const answer = () => act(async () => waits.shift()?.())
    await click(/^Repair/)
    await answer()
    await click('Undo')
    const repairs = () => screen.getAllByRole('button', { name: /^Repair/ }) as HTMLButtonElement[]
    expect(repairs().every(button => button.disabled)).toBe(true)
    await answer()
    await click(/^Repair/, 1)
    await answer()
    expect(at.held.crawler.scrapPool).toEqual({ tl2: 5 })
    expect(at.held.crawler.crawlerBays?.map(b => b.condition)).toEqual(['damaged', 'intact'])
  })
})

describe('an upgrade between a repair and its Undo', () => {
  test('keeps the Bay it repairs for free, and the Scrap comes back', async () => {
    const at = live(TWO_DOWN)
    render(<Works at={at} />)
    await click(/^Repair/)
    await act(async () =>
      at.write({
        techLevel: 3,
        crawlerBays: TWO_DOWN.crawlerBays?.map(b => ({ ...b, condition: 'intact' }))
      })
    )
    await click('Undo')
    expect(at.held.crawler.scrapPool).toEqual({ tl2: 10 })
    expect(at.held.crawler.crawlerBays?.map(b => b.condition)).toEqual(['intact', 'intact'])
  })
})

describe('the Bay a Deterioration roll leaves to pick (p.219)', () => {
  const owed = { ...SETTLED, deteriorated: true, bayOwed: true }
  const whole = { ...TWO_DOWN, crawlerBays: [{ bayRef: 'med-bay' }, { bayRef: 'mech-bay' }] }

  test('is asked for from the room’s record, after a reload too, and claimed with its damage', async () => {
    const claim = mock(async () => 'made' as const)
    render(<Works at={live(whole)} view={owed} claim={claim} />)
    // Nothing is Damaged yet, so nothing can be said to be already.
    expect(screen.queryByRole('button', { name: 'Damaged on the sheet for this roll' })).toBeNull()
    await click(/^Damage Mech Bay/)
    expect(claim).toHaveBeenCalledWith('owed-bay', 'c', {
      crawlerBays: [{ bayRef: 'med-bay' }, { bayRef: 'mech-bay', condition: 'damaged' }]
    })
  })

  test('one Damaged on the sheet by hand settles it, and damages no other', async () => {
    const claim = mock(async () => 'made' as const)
    render(<Works at={live(TWO_DOWN)} view={{ ...owed, damagedBefore: [] }} claim={claim} />)
    expect(screen.queryByRole('button', { name: /^Damage / })).toBeNull()
    await click('Damaged on the sheet for this roll')
    expect(claim).toHaveBeenCalledWith('owed-bay', 'c', {})
  })

  test('a Bay Damaged before the roll does not settle it; one Damaged since does', async () => {
    const oneDown = {
      ...whole,
      crawlerBays: [{ bayRef: 'med-bay', condition: 'damaged' as const }, { bayRef: 'mech-bay' }]
    }
    const at = live(oneDown)
    render(<Works at={at} view={{ ...owed, damagedBefore: [0] }} />)
    const byHand = () =>
      screen.queryByRole('button', { name: 'Damaged on the sheet for this roll' })
    expect(byHand()).toBeNull()
    await act(async () => at.write({ crawlerBays: TWO_DOWN.crawlerBays }))
    expect(byHand()).toBeTruthy()
  })

  test('a repair from before the roll is not taken back past it, as the Bay it owes', async () => {
    const at = live(TWO_DOWN)
    const { rerender } = render(<Works at={at} />)
    await click(/^Repair/)
    expect(screen.getByRole('button', { name: 'Undo' })).toBeTruthy()
    rerender(<Works at={at} view={{ ...owed, damagedBefore: [1] }} />)
    await waitFor(() => expect(toast.getToasts().map(t => t.id)).not.toContain('crawler-works:c'))
  })

  test('a Bay Damaged before the roll settles it only by its own button once repaired, not by the repair’s Undo', async () => {
    const at = live(TWO_DOWN)
    render(<Works at={at} view={{ ...owed, damagedBefore: [0, 1] }} />)
    const byHand = () =>
      screen.queryByRole('button', { name: 'Damaged on the sheet for this roll' })
    await click(/^Repair/)
    await click('Undo')
    expect(at.held.crawler.crawlerBays?.[0]?.condition).toBe('damaged')
    expect(byHand()).toBeNull()
    await click(/^Repair/)
    expect(screen.getByRole('button', { name: /^Damage Med Bay/ })).toBeTruthy()
    // On the crawler's sheet, a mark and a repair undone read alike.
    await act(async () => at.write({ crawlerBays: TWO_DOWN.crawlerBays }))
    expect(byHand()).toBeNull()
  })

  test('dice that do not load say so, and the roll is still there to make', async () => {
    const poor = { ...whole, scrapPool: {} }
    const unpaid = { ...SETTLED, upkeepSpent: false }
    const rollFor = () => Promise.reject(new Error('chunk'))
    render(<Works at={live(poor)} view={unpaid} rollFor={rollFor} />)
    await click('Roll Deterioration')
    expect(screen.getByText('The dice could not be rolled. Try again.')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Roll Deterioration' })).toBeTruthy()
  })

  test('is still asked for when the write is refused', async () => {
    render(<Works at={live(whole)} view={owed} claim={async () => 'already' as const} />)
    await click(/^Damage Mech Bay/)
    expect(screen.getByRole('button', { name: /^Damage Mech Bay/ })).toBeTruthy()
  })
})

describe('the Research Engineer’s craft in Downtime (p.216)', () => {
  const engineering = {
    ...TWO_DOWN,
    type: 'engineering',
    crawlerBays: [],
    scrapPool: { tl2: 40, tl3: 40 }
  }

  let run = 0
  /** The row a Research Engineer makes, a Tech 3 System on this crawler. */
  async function craftOfResearch() {
    await act(async () => {
      fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'Composite Armour' } })
    })
    const row = screen.getAllByText('Research Engineer')[0]?.closest('li')
    if (!row) throw new Error('no ware above the crawler’s Tech Level')
    return row.querySelector('button') as HTMLButtonElement
  }
  async function open(used: boolean, claim: () => Promise<ClaimAnswer>, answer = async () => {}) {
    const at = live(engineering, answer)
    run += 1
    const research = { runId: `run-${run}`, used, claim }
    const panel = (crawler: typeof engineering, key = 'first') => (
      <>
        <ToasterMount />
        <CraftingBay
          key={key}
          crawler={crawler}
          mech={null}
          store={at.store}
          canWrite
          research={research}
        />
      </>
    )
    const { rerender } = render(panel(engineering))
    return {
      at,
      craft: await craftOfResearch(),
      /** The panel closed and opened again. */
      reopen: async () => {
        rerender(panel(engineering, 'again'))
        return craftOfResearch()
      },
      now: (crawler: typeof engineering) => rerender(panel(crawler))
    }
  }

  test('is claimed from the room before its Scrap is spent; Undo gives it back to this tab', async () => {
    const claim = mock(async () => 'made' as const)
    const { at, craft } = await open(false, claim)
    await act(async () => fireEvent.click(craft))
    expect(claim).toHaveBeenCalledTimes(1)
    expect(at.held.crawler.cargoLots).toHaveLength(1)
    await click('Undo')
    expect(at.held.crawler.cargoLots).toHaveLength(0)
    await act(async () => fireEvent.click(craft))
    expect(claim).toHaveBeenCalledTimes(1)
    expect(at.held.crawler.cargoLots).toHaveLength(1)
  })

  test('no second craft goes out while the first is on its way', async () => {
    let letGo = () => {}
    const { craft } = await open(
      false,
      async () => 'made',
      () => new Promise(done => (letGo = done))
    )
    await act(async () => fireEvent.click(craft))
    expect(craft.disabled).toBe(true)
    await act(async () => letGo())
    // Made, though the room's word of it is not read yet: one a Downtime.
    expect(craft.disabled).toBe(true)
  })

  test('nor from the panel closed and opened again while it is', async () => {
    const waits: (() => void)[] = []
    const { at, craft, reopen } = await open(
      false,
      async () => 'made',
      () => new Promise(done => waits.push(done))
    )
    await act(async () => fireEvent.click(craft))
    const again = await reopen()
    expect(again.disabled).toBe(true)
    await act(async () => fireEvent.click(again))
    for (let i = 0; i < 3; i++) await act(async () => waits.shift()?.())
    expect(at.held.crawler.cargoLots).toHaveLength(1)
  })

  test('Undo gives it back though the crawler has gone up a Tech Level since', async () => {
    const claim = mock(async () => 'made' as const)
    const { at, craft, now } = await open(false, claim)
    await act(async () => fireEvent.click(craft))
    now({ ...engineering, techLevel: 3 })
    await click('Undo')
    expect(at.held.crawler.cargoLots).toHaveLength(0)
    // Given back: the next is made without asking the room again.
    now(engineering)
    await act(async () => fireEvent.click(craft))
    expect(claim).toHaveBeenCalledTimes(1)
    expect(at.held.crawler.cargoLots).toHaveLength(1)
  })

  test('is off once the room has it made, and spends nothing where the claim fails', async () => {
    const spent = await open(true, async () => 'made')
    expect(spent.craft.disabled).toBe(true)
    cleanup()
    const refused = await open(false, async () => 'already')
    await act(async () => fireEvent.click(refused.craft))
    expect(refused.at.held.crawler.scrapPool).toEqual({ tl2: 40, tl3: 40 })
  })

  test('a claim whose answer was lost leaves the craft to this tab, claimed or not', async () => {
    const answers: ClaimAnswer[] = ['unheard', 'made']
    const { at, craft } = await open(false, async () => answers.shift() ?? 'unsent')
    await act(async () => fireEvent.click(craft))
    expect(at.held.crawler.scrapPool).toEqual({ tl2: 40, tl3: 40 })
    // The room had it after all, and knows this tab's own claim again.
    await act(async () => fireEvent.click(craft))
    expect(at.held.crawler.cargoLots).toHaveLength(1)
  })

  test('a craft sent and never answered may be made: it is not offered as a second', async () => {
    const unanswered = async () => {
      throw new WritesBlockedOffline('unanswered')
    }
    const { at, craft } = await open(true, async () => 'made', unanswered)
    act(() => useResearchBack.getState().lose(`run-${run}`))
    await act(async () => fireEvent.click(craft))
    expect(at.held.crawler.cargoLots ?? []).toHaveLength(0)
    expect(craft.disabled).toBe(true)
  })

  test('a claim never heard that another screen made is no craft of this tab’s', async () => {
    const answers: ClaimAnswer[] = ['unheard', 'already']
    const { at, craft } = await open(false, async () => answers.shift() ?? 'unsent')
    await act(async () => fireEvent.click(craft))
    await act(async () => fireEvent.click(craft))
    expect(at.held.crawler.scrapPool).toEqual({ tl2: 40, tl3: 40 })
  })
})

test('a part crafted onto a Mech waits for a mark on its way there', async () => {
  const mech = mechFixture({ id: 'm', systems: [], modules: [] })
  const sent = mock(async () => {})
  const crawler = { ...TWO_DOWN, crawlerBays: [], scrapPool: { tl2: 40 } }
  const store = {
    get: (kind: string) => (kind === 'mech' ? mech : crawler),
    transfer: sent
  } as unknown as PlayStore
  render(<CraftingBay crawler={crawler} mech={mech} store={store} canWrite />)
  await act(async () => {
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'Red Laser' } })
  })
  let land = () => {}
  void writeInTurn(loadoutTurn('m'), () => new Promise<void>(done => (land = done)))
  const [button] = screen.getAllByRole('button', { name: /^Craft onto / })
  if (!button) throw new Error('nothing to mount')
  await act(async () => fireEvent.click(button))
  expect(sent).not.toHaveBeenCalled()
  await act(async () => land())
  expect(sent).toHaveBeenCalledTimes(1)
})

describe('the Trading Bay’s wares (p.223)', () => {
  test('a second press while the first Buy is on its way buys nothing more', async () => {
    const waits: (() => void)[] = []
    const at = live(
      { ...TWO_DOWN, crawlerBays: [{ bayRef: 'trading-bay' }], scrapPool: { tl2: 30 } },
      () => new Promise(done => waits.push(done))
    )
    const ware = waresAt('system', 2, undefined)[0]
    if (ware === undefined) throw new Error('no System at Tech 2')
    useTradeRolls.getState().put('c', {
      rolled: { roll: 12, label: 'Systems', tl: 2 },
      offers: [ware],
      bought: []
    })
    function Bay() {
      const [, draw] = useState(0)
      at.redraw.now = () => draw(n => n + 1)
      return (
        <TradeStepBay
          crawler={at.held.crawler}
          store={at.store}
          rollFor={async () => () => 7}
          canWrite
        />
      )
    }
    render(<Bay />)
    const buy = screen.getByRole('button', { name: /^Buy/ })
    fireEvent.click(buy)
    fireEvent.click(buy)
    for (let i = 0; i < 3; i++) await act(async () => waits.shift()?.())
    expect(at.held.crawler.scrapPool).toEqual({ tl2: 30 - ware.price })
    expect(at.held.crawler.cargoLots).toHaveLength(1)
  })
})
