/**
 * PlayDowntimeCraftTrade — solo Craft · Trade inside Downtime (r6 D4): the
 * crawler's Crafting Bay and Trading Bay with their controls, opened as the
 * row's body, never a trip to the crawler's sheet. Each unit's sheet is a tap
 * away on the screen (`useOpenSheet`, play.md §18) and Close folds the panel
 * back into its row. Loaded only once Open is pressed (the sheet route's
 * bundle budget).
 *
 *  - **Crafting Bay** (r6 D5, Core Book p.222): find a Mech Chassis, System or
 *    Module of the crawler's Tech Level or lower (a Research Engineer makes one
 *    a level higher each Downtime, p.216); Craft spends its Salvage Value in Scrap of
 *    its Tech Level or higher from the pool, then mounts it on the mech or
 *    stores it in the hold (a Chassis is only stored), and lands on the Feed. Short, it says how much is
 *    missing and spends nothing.
 *  - **Scrap Pool** heads it (r8 D1): the crawler's Scrap by Tech Level, and a
 *    Craft or Buy the pool cannot pay is off, saying how much is short.
 *  - **Trading Bay** (r6 D6, p.223): the availability roll picks the wares at
 *    random at the rolled Tech Level, each with Choose instead and a Buy that
 *    spends the Scrap and stores it; Trade Scrap opens the fixed-rate exchange
 *    (`CrawlerEconomyControl`, the sheet's own dialog).
 *
 * A damaged bay says so in place of its controls (p.222, p.223). Inside the
 * row's body everything is plain content (N3, play.md §12).
 */

import type { Crawler } from 'game-domain/schemas/crawler'
import type { Mech } from 'game-domain/schemas/mech'
import type { ReactNode } from 'react'
import { useState } from 'react'
import { CrawlerEconomyControl } from '../build/sheet/CrawlerEconomyControl'
import { Button, capsLabel, Mention, SearchField, Stat, toast } from '../components/index'
import { mountTakenBack } from '../lib/cargo/mountsBack'
import { rollDie } from '../lib/dice'
import { diceInTheAir, onceLanded } from '../lib/rollSuspense'
import { bayGate } from '../lib/rules/crawlerEconomy'
import { performTradingRoll, TRADING_AVAILABILITY_LABEL } from '../lib/rules/tradingBay'
import { askWrite, runWrite } from '../lib/runWrite'
import { useScrapTurn } from '../lib/useScrapTurn'
import { useStanding } from '../lib/useStanding'
import { loadoutTurn, scrapTurn, writeInTurn } from '../lib/writeInTurn'
import { componentsCopy } from '../messages/components'
import { libCargoCopy } from '../messages/lib-cargo'
import { libRulesCopy } from '../messages/lib-rules'
import { playCopy } from '../messages/play'
import { playDowntimeCopy } from '../messages/play-downtime'
import { PLAY_TXN, PLAY_UNDO } from '../replica/provenance'
import { WritesBlockedOffline } from '../replica/sync'
import { useUnits } from '../replica/units'
import type { Crafted, Ware } from './craftTrade.model'
import {
  craftUpdates,
  findCraftables,
  shortOf,
  spendFor,
  storePatch,
  tradeOffers,
  uncraftUpdates,
  waresAt
} from './craftTrade.model'
import { recordPlayChange } from './playRolls.model'
import { poolChips } from './scrapPool.model'
import type { ClaimAnswer } from './situation.model'
import type { TradeRoll } from './tradeRoll.model'
import { useResearchBack, useTradeRolls } from './tradeRoll.model'
import { useOpenSheet } from './useOpenSheet'
import type { PlayActions } from './usePlayActions'

const HEAD = capsLabel()

type Props = {
  crawler: Crawler
  mech: Mech | null
  store: PlayActions['store']
  rollFor: PlayActions['rollFor']
  canWrite: boolean
  /**
   * This Downtime's one craft above the crawler's Tech Level (p.216): whether
   * the room has it made, and claiming it. The sheet, with none, only says it.
   */
  research: { runId: string; used: boolean; claim: () => Promise<ClaimAnswer> }
  onClose: () => void
}

export function PlayDowntimeCraftTrade({
  crawler,
  mech,
  store,
  rollFor,
  canWrite,
  research,
  onClose
}: Props) {
  const setSheet = useOpenSheet()
  const crafting = bayGate(crawler, 'crafting-bay')
  return (
    <div className="su-play-resolve">
      <ScrapPoolLine crawler={crawler} />
      <p>
        <Button
          size="mini"
          onClick={() => setSheet({ kind: 'crawler', id: crawler.id, name: crawler.name })}
        >
          {playCopy('craftSheetOf', { name: crawler.name })}
        </Button>{' '}
        {mech && (
          <Button
            size="mini"
            onClick={() => setSheet({ kind: 'mech', id: mech.id, name: mech.name })}
          >
            {playCopy('craftSheetOf', { name: mech.name })}
          </Button>
        )}{' '}
        <Button size="mini" onClick={onClose}>
          {playCopy('craftBackToTheStep')}
        </Button>
      </p>
      <p className={HEAD}>{playCopy('craftingBay')}</p>
      {crafting.damaged ? (
        <p className="su-play-act__need">{playCopy('craftingBayDamaged')}</p>
      ) : (
        <CraftingBay
          crawler={crawler}
          mech={mech}
          store={store}
          canWrite={canWrite}
          research={research}
        />
      )}
      <p className={HEAD}>{playCopy('tradingBay')}</p>
      <TradingBaySection crawler={crawler} store={store} rollFor={rollFor} canWrite={canWrite} />
    </div>
  )
}

type TradeProps = Pick<Props, 'crawler' | 'store' | 'rollFor' | 'canWrite'>

/**
 * The Trade step's body, solo with a crawler (r8 D3, SB8-09): the roll the
 * step names, here where it is named, with the Scrap Pool it spends from. The
 * roll is the one Craft · Trade shows (`tradeRoll.model.ts`), so it is made once.
 */
export function TradeStepBay(props: TradeProps) {
  return (
    <div className="su-play-resolve">
      <ScrapPoolLine crawler={props.crawler} />
      <TradingBaySection {...props} />
    </div>
  )
}

/** The Trading Bay: its roll and wares, then Trade Scrap; damaged, why not (p.223). */
function TradingBaySection({ crawler, store, rollFor, canWrite }: TradeProps) {
  const [exchange, setExchange] = useState(false)
  if (bayGate(crawler, 'trading-bay').damaged)
    return <p className="su-play-act__need">{playCopy('tradingBayDamaged')}</p>
  return (
    <>
      <TradingBay crawler={crawler} store={store} rollFor={rollFor} canWrite={canWrite} />
      <Button size="mini" disabled={!canWrite} onClick={() => setExchange(true)}>
        {playCopy('tradeScrap')}
      </Button>
      <CrawlerEconomyControl
        crawler={crawler}
        store={useUnits}
        open={exchange ? 'trade' : null}
        onClose={() => setExchange(false)}
        txn={PLAY_TXN}
      />
    </>
  )
}

/**
 * The panel's head: the crawler's Scrap Pool by Tech Level, so every price
 * below is read against it (r8 D1, SB8-10).
 */
function ScrapPoolLine({ crawler }: { crawler: Crawler }) {
  const chips = poolChips(crawler.scrapPool)
  return (
    <ul className="su-play-dt-lines" aria-label={playDowntimeCopy('scrapPool')}>
      <li className="su-play-dt-line">
        <strong className="su-play-dt-line__label">{playDowntimeCopy('scrapPool')}</strong>
        <span className="su-play-dt-line__chips">
          {chips.length === 0 ? (
            <Stat size="mini" label={playDowntimeCopy('scrapPoolNone')} />
          ) : (
            chips.map(chip => (
              <Stat key={chip.label} size="mini" label={chip.label} value={chip.value} />
            ))
          )}
        </span>
      </li>
    </ul>
  )
}

/** A price the pool cannot pay: the press is off and this says why (r8 D1). */
function ShortNeed({ short, tl }: { short: number; tl: number }) {
  return short > 0 ? (
    <span className="su-play-act__need">{playDowntimeCopy('shortOfScrap', { short, tl })}</span>
  ) : null
}

/** What a spend came to, in words: what was spent, or how much is missing. */
function shortText(short: number, tl: number) {
  return playCopy('craftShort', { short, tl })
}

function WareLine({
  ware,
  chip,
  children
}: {
  ware: Ware
  /** Who else makes it, beside its Tech Level. */
  chip?: string | undefined
  children: ReactNode
}) {
  return (
    <li className="su-play-dt-line">
      <strong className="su-play-dt-line__label">
        <Mention entityRef={ware.ref}>{ware.name}</Mention>
      </strong>
      <span className="su-play-dt-line__chips">
        <Stat size="mini" label={playCopy('techShort', { tl: ware.tl })} />
        {chip !== undefined && <Stat size="mini" label={chip} />}
        <Stat size="mini" label={playCopy('craftCost')} value={`${ware.price} T${ware.tl}+`} />
      </span>
      {children}
    </li>
  )
}

/** The Crafting Bay's search and Craft; the crawler sheet's Crafting Bay opens it too (r7 D7). */
export function CraftingBay({
  crawler,
  mech,
  store,
  canWrite,
  research
}: Pick<Props, 'crawler' | 'mech' | 'store' | 'canWrite'> & Partial<Pick<Props, 'research'>>) {
  const [query, setQuery] = useState('')
  const [note, setNote] = useState<string | null>(null)
  const found = findCraftables(crawler.techLevel, query, crawler.type)
  // An Undo gives the craft back to this tab: the room's claim is made once and stays.
  const givenBack = useResearchBack(s => research !== undefined && s.back.has(research.runId))
  const lost = useResearchBack(s => research !== undefined && s.lost.has(research.runId))
  const making = useResearchBack(s => research !== undefined && s.making.has(research.runId))
  const { give: giveBack, lose, make } = useResearchBack.getState()
  const [crafting, setCrafting] = useState(false)
  const spent = useResearchBack(s => research !== undefined && s.spent.has(research.runId))
  const researched = (research?.used === true || spent) && !givenBack && !lost
  const isResearch = (ware: Ware) => ware.tl > crawler.techLevel
  const pool = crawler.scrapPool ?? {}

  /** One craft at a time; the Research Engineer's is claimed before its Scrap is spent. */
  async function press(ware: Ware, install: boolean) {
    const claims = research !== undefined && isResearch(ware)
    // Out already, from this panel or one closed since: one a Downtime (p.216).
    const { making: out, spent: made } = useResearchBack.getState()
    if (claims && (out.has(research.runId) || made.has(research.runId))) return
    setCrafting(true)
    if (claims) make(research.runId, true)
    try {
      if (claims) {
        const answer = givenBack ? 'made' : await research.claim()
        if (answer === 'unheard') return lose(research.runId)
        // The room knows this tab's own claim again: "already" is another's.
        if (answer === 'already') return giveBack(research.runId, false)
        if (answer === 'unsent') return
        // Held until the craft lands, so a refused write leaves it to make again.
        giveBack(research.runId, true)
      }
      if ((await craft(ware, install, claims)) && claims) giveBack(research.runId, false)
    } finally {
      if (claims) make(research.runId, false)
      setCrafting(false)
    }
  }

  /** In the crawler's Scrap's turn, and first the Mech's loadout's where the craft is on one. */
  function inTurn<T>(mechId: string | null, write: () => Promise<T>): Promise<T> {
    const paid = () => writeInTurn(scrapTurn(crawler.id), write)
    return mechId === null ? paid() : writeInTurn(loadoutTurn(mechId), paid)
  }

  /** True once the craft has landed. `claimed`: it is the Research Engineer's one. */
  const craft = (ware: Ware, install: boolean, claimed: boolean): Promise<boolean> =>
    askWrite(() =>
      inTurn(install ? (mech?.id ?? null) : null, async () => {
        const fresh = store.get('crawler', crawler.id) ?? crawler
        const freshMech = mech ? (store.get('mech', mech.id) ?? mech) : null
        // The Scrap and the item are one change, so one Undo takes both back (r7 D6).
        const done = craftUpdates(fresh, freshMech, ware, install)
        if (!done.ok) {
          setNote(shortText(done.short, done.tl))
          return false
        }
        await store.transfer({ updates: done.updates }, PLAY_TXN).catch((error: unknown) => {
          // Sent and never answered, it may have been made: never offered as a second.
          const unheard = error instanceof WritesBlockedOffline && error.reason === 'unanswered'
          if (unheard && claimed && research) giveBack(research.runId, false)
          throw error
        })
        const where =
          done.crafted.mechId !== null && freshMech ? freshMech.name : playCopy('craftStorageBay')
        const said = playCopy('crafted', {
          name: ware.name,
          scrap: ware.price,
          tl: ware.tl,
          where
        })
        recordPlayChange(said)
        setNote(said)
        toast(said, {
          id: `craft:${crawler.id}`,
          action: { label: componentsCopy('undo'), onClick: () => uncraft(done.crafted, claimed) }
        })
        return true
      })
    )

  /**
   * The craft's Undo: its Scrap back in the pool and the item off, as one batch.
   * `claimed` is as it was made: the crawler may have gone up a Tech Level since.
   */
  function uncraft(crafted: Crafted, claimed: boolean) {
    runWrite(() =>
      inTurn(crafted.mechId, async () => {
        const now = store.get('crawler', crawler.id) ?? crawler
        const onMech = crafted.mechId === null ? null : store.get('mech', crafted.mechId)
        const updates = uncraftUpdates(now, onMech, crafted)
        if (updates === null) {
          setNote(libCargoCopy('partIsGone'))
          return
        }
        await store.transfer({ updates }, PLAY_UNDO)
        if (crafted.mechId !== null && crafted.copies)
          mountTakenBack(crafted.mechId, crafted.ware.slug, crafted.copies)
        const said = playDowntimeCopy('uncrafted', { name: crafted.ware.name })
        if (research !== undefined && claimed) giveBack(research.runId, true)
        recordPlayChange(said)
        setNote(said)
      })
    )
  }

  return (
    <>
      <SearchField
        type="search"
        placeholder={playCopy('craftFind')}
        aria-label={playCopy('craftFind')}
        value={query}
        onChange={e => setQuery(e.target.value)}
      />
      {found.length > 0 && (
        <ul className="su-play-dt-lines" aria-label={playCopy('craftables')}>
          {found.map(ware => {
            const short = shortOf(pool, ware)
            const spent = researched && !making && isResearch(ware)
            const off = !canWrite || short > 0 || spent || crafting || (making && isResearch(ware))
            return (
              <WareLine
                key={`${ware.kind}:${ware.slug}`}
                ware={ware}
                chip={isResearch(ware) ? playDowntimeCopy('researchEngineer') : undefined}
              >
                {spent && (
                  <span className="su-play-act__need">{playDowntimeCopy('researchUsed')}</span>
                )}
                <ShortNeed short={short} tl={ware.tl} />
                {mech && ware.kind !== 'chassis' && (
                  <Button size="mini" disabled={off} onClick={() => void press(ware, true)}>
                    {playCopy('craftOnto', { name: mech.name })}
                  </Button>
                )}
                <Button size="mini" disabled={off} onClick={() => void press(ware, false)}>
                  {playCopy('craftAndStore')}
                </Button>
              </WareLine>
            )
          })}
        </ul>
      )}
      {note && (
        <p className="su-play-resolve__note" aria-live="polite">
          {note}
        </p>
      )}
    </>
  )
}

function TradingBay({ crawler, store, rollFor, canWrite }: TradeProps) {
  const { saving, press } = useScrapTurn(crawler.id)
  const shared = useTradeRolls(s => s.byCrawler[crawler.id])
  const put = useTradeRolls(s => s.put)
  const rolled = shared?.rolled ?? null
  const offers = shared?.offers ?? []
  const bought = new Set(shared?.bought ?? [])
  const [choosing, setChoosing] = useState<number | null>(null)
  const [note, setNote] = useState<string | null>(null)
  /** The shared roll with `change` made to it, read fresh. */
  const update = (change: (was: TradeRoll) => Partial<TradeRoll>) => {
    const was = useTradeRolls.getState().byCrawler[crawler.id]
    if (was) put(crawler.id, { ...was, ...change(was) })
  }

  const standing = useStanding(canWrite)
  async function roll() {
    await diceInTheAir()
    // The step moved on while they were in the air: never thrown.
    if (!standing.current) return
    const { type: typeRef } = crawler
    const result = await onceLanded(() =>
      performTradingRoll({
        crawlerTl: crawler.techLevel,
        typeRef,
        rollOn: table => rollFor(table, playCopy('tradingBay'))
      })
    )
    const label = TRADING_AVAILABILITY_LABEL[result.availability]
    put(crawler.id, {
      rolled: {
        roll: result.roll,
        label: result.rerolled ? `${libRulesCopy('tradeRerolled')} ${label}` : label,
        tl: result.sourceTl
      },
      // What is for sale is picked at random at the rolled Tech Level (p.223),
      // on Randsum's dice like every other roll.
      offers: tradeOffers(result.availability, result.sourceTl, rollDie, typeRef),
      bought: []
    })
  }

  function buy(ware: Ware) {
    press(async () => {
      // The Trade step and Craft · Trade show one roll: bought in either is bought.
      const sold = useTradeRolls.getState().byCrawler[crawler.id]?.bought ?? []
      if (sold.includes(`${ware.kind}:${ware.slug}`)) return
      const fresh = store.get('crawler', crawler.id) ?? crawler
      const spent = spendFor(fresh.scrapPool ?? {}, ware)
      if (!spent.ok) {
        setNote(shortText(spent.short, spent.tl))
        return
      }
      await store.update('crawler', crawler.id, storePatch(fresh, spent.pool, ware), PLAY_TXN)
      const said = playCopy('bought', { name: ware.name, scrap: ware.price, tl: ware.tl })
      recordPlayChange(said)
      update(was => ({ bought: [...was.bought, `${ware.kind}:${ware.slug}`] }))
      setNote(said)
    })
  }

  const choices =
    choosing === null
      ? []
      : waresAt(offers[choosing]?.kind ?? 'system', rolled?.tl ?? 1, crawler.type)
  return (
    <>
      {rolled === null ? (
        <Button size="mini" disabled={!canWrite} onClick={() => void roll()}>
          {playCopy('rollAvailability')}
        </Button>
      ) : (
        <p className="su-play-resolve__note" aria-live="polite">
          {rolled.roll} · {rolled.label}
        </p>
      )}
      {offers.length > 0 && (
        <ul className="su-play-dt-lines" aria-label={playCopy('forSale')}>
          {offers.map((ware, i) => {
            const sold = bought.has(`${ware.kind}:${ware.slug}`)
            const short = shortOf(crawler.scrapPool ?? {}, ware)
            return (
              <WareLine key={`${ware.kind}:${ware.slug}`} ware={ware}>
                {sold ? (
                  <Stat size="mini" label={playCopy('boughtState')} />
                ) : (
                  <>
                    <Button size="mini" onClick={() => setChoosing(choosing === i ? null : i)}>
                      {playCopy('chooseInstead')}
                    </Button>
                    <ShortNeed short={short} tl={ware.tl} />
                    <Button
                      size="mini"
                      disabled={!canWrite || saving || short > 0}
                      onClick={() => buy(ware)}
                    >
                      {playCopy('buyFor', { scrap: ware.price, tl: ware.tl })}
                    </Button>
                  </>
                )}
              </WareLine>
            )
          })}
        </ul>
      )}
      {choosing !== null && (
        <ul className="su-play-dt-lines" aria-label={playCopy('chooseInstead')}>
          {choices.map(ware => (
            <li key={ware.slug} className="su-play-dt-line">
              <Button
                size="mini"
                onClick={() => {
                  update(was => ({
                    offers: was.offers.map((w, i) => (i === choosing ? ware : w))
                  }))
                  setChoosing(null)
                }}
              >
                {ware.name}
              </Button>
            </li>
          ))}
        </ul>
      )}
      {note && (
        <p className="su-play-resolve__note" aria-live="polite">
          {note}
        </p>
      )}
    </>
  )
}
