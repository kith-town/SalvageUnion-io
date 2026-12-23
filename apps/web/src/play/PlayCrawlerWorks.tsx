/**
 * PlayCrawlerWorks — what a crew does to its crawler in Downtime's Upkeep step
 * (Core Book pp.218-220), for whoever pays the Upkeep: solo in the step box
 * (`PlayDowntimeStep`), in a Game on the Mediator's Upkeep row.
 *
 *  - **Deterioration** where the pool cannot pay: Roll Deterioration settles
 *    the Upkeep (`rollDeterioration`), and a 6-10 asks which Bay is Damaged
 *    until one is (`owed-bay`).
 *  - **Upgrade Pool**: Fund opens the sheet's own Upgrade dialog, and reads
 *    Upgrade once the pool is full (p.218).
 *  - **Repairs** (p.220): each damaged Bay for 5 Scrap, and SP for 1 Scrap
 *    each, both of the crawler's Tech Level or higher. A pool too small says
 *    by how much and the press is off; each change says itself with Undo.
 *
 * Plain content in its box (N3, play.md §12). Loaded with the step (the sheet
 * route's bundle budget).
 */

import type { Crawler } from 'game-domain/schemas/crawler'
import { useEffect, useState } from 'react'
import { crawlerMaxSP, resolvePoolStart } from 'salvageunion-reference/rules'
import { CrawlerEconomyControl } from '../build/sheet/CrawlerEconomyControl'
import { Button, capsLabel, cn, Stat, toast } from '../components/index'
import {
  crawlerUpgradeQuote,
  poolShortfall,
  refundDraws,
  restoreSpPatch,
  withBayDamaged
} from '../lib/rules/crawlerEconomy'
import { BAY_REPAIR_COST, bayRepairPatch } from '../lib/rules/crawlerItems'
import { useScrapTurn } from '../lib/useScrapTurn'
import { componentsCopy } from '../messages/components'
import { playCopy } from '../messages/play'
import { playDowntimeCopy } from '../messages/play-downtime'
import { PLAY_TXN, PLAY_UNDO } from '../replica/provenance'
import { useUnits } from '../replica/units'
import { recordPlayChange } from './playRolls.model'
import {
  bayName,
  damagedBays,
  rollDeterioration,
  upkeepShort,
  useDeterioration
} from './playUpkeep.model'
import type { DowntimeView, PlayDowntime } from './situation.model'
import type { PlayActions } from './usePlayActions'

/**
 * One change to the crawler: its patch, and what takes only it back off the
 * crawler as it then is. Null once damage has used the repair up: its Scrap is
 * not handed back for a repair that did its work.
 */
type Change = {
  patch: Partial<Crawler>
  takeBack: (now: Crawler) => Partial<Crawler> | null
}

/** The line that says a change here, with its Undo. */
const toastId = (crawlerId: string) => `crawler-works:${crawlerId}`

const NONE: readonly number[] = []
const HEAD = capsLabel()
const LINE_LABEL = cn('su-play-dt-line__label', capsLabel({ weight: 'inherit' }))

type Props = {
  crawler: Crawler
  store: PlayActions['store']
  rollFor: PlayActions['rollFor']
  downtime: Pick<PlayDowntime, 'downtime' | 'claim'>
  canWrite: boolean
}

export function PlayCrawlerWorks({ crawler, store, rollFor, downtime, canWrite }: Props) {
  const { upkeepSpent, deteriorated = false } = downtime.downtime
  const [dialog, setDialog] = useState(false)
  const quote = crawlerUpgradeQuote(crawler.techLevel, crawler.upgradePool ?? 0)

  // One change at a time: the next is read off the crawler the last one left.
  // An Undo is one too: pressed with another out, it waits its turn.
  const { saving, press, queue } = useScrapTurn(crawler.id)
  const ready = canWrite && !saving

  /** Write a change read off the crawler as it is now, said with an Undo that takes back only it. */
  function change(make: (fresh: Crawler) => Change | null, said: string) {
    const now = () => store.get('crawler', crawler.id) ?? crawler
    press(async () => {
      const made = make(now())
      if (made === null) return
      await store.update('crawler', crawler.id, made.patch, PLAY_TXN)
      recordPlayChange(said)
      toast(said, {
        id: toastId(crawler.id),
        action: {
          label: componentsCopy('undo'),
          onClick: () =>
            queue(async () => {
              const back = made.takeBack(now())
              if (back === null) {
                toast(playDowntimeCopy('repairUsedUp'), { id: toastId(crawler.id) })
                return
              }
              await store.update('crawler', crawler.id, back, PLAY_UNDO)
              recordPlayChange(playDowntimeCopy('tookBack', { what: said }))
            })
        }
      })
    })
  }

  return (
    <div className="su-play-resolve">
      {(deteriorated || (!upkeepSpent && upkeepShort(crawler) > 0)) && (
        <Deteriorating
          crawler={crawler}
          store={store}
          rollFor={rollFor}
          claim={downtime.claim}
          view={downtime.downtime}
          canWrite={canWrite}
        />
      )}
      <p className={HEAD}>{playDowntimeCopy('crawlerRepairs')}</p>
      <ul className="su-play-dt-lines" aria-label={playDowntimeCopy('crawlerRepairs')}>
        {quote !== null && (
          <li className="su-play-dt-line">
            <strong className={LINE_LABEL}>{playDowntimeCopy('upgradePool')}</strong>
            <span className="su-play-dt-line__chips">
              <Stat
                size="mini"
                label={playCopy('craftCost')}
                value={`${crawler.upgradePool ?? 0}/${quote.cost}`}
              />
            </span>
            <Button size="mini" disabled={!ready} onClick={() => setDialog(true)}>
              {playDowntimeCopy(quote.affordable ? 'upgradeNow' : 'fundUpgrade')}
            </Button>
          </li>
        )}
        <RestoreSp crawler={crawler} canWrite={ready} change={change} />
        <DamagedBays crawler={crawler} canWrite={ready} change={change} />
      </ul>
      <CrawlerEconomyControl
        crawler={crawler}
        store={useUnits}
        open={dialog ? 'upgrade' : null}
        onClose={() => setDialog(false)}
        txn={PLAY_TXN}
      />
    </div>
  )
}

type LineProps = {
  crawler: Crawler
  canWrite: boolean
  change: (make: (fresh: Crawler) => Change | null, said: string) => void
}

/** The roll unpaid Upkeep owes, what it came to, and the Bay a 6-10 leaves to pick. */
function Deteriorating({
  crawler,
  store,
  rollFor,
  claim,
  view,
  canWrite
}: Pick<Props, 'crawler' | 'store' | 'rollFor' | 'canWrite'> & {
  claim: PlayDowntime['claim']
  view: DowntimeView
}) {
  const { deteriorated: rolled = false, bayOwed = false, damagedBefore = NONE, runId = '' } = view
  const last = useDeterioration(s => s.said[runId])
  const put = useDeterioration(s => s.put)
  const [asking, setAsking] = useState(false)

  /** One claim at a time; a failed one has said so, and the button stays. */
  async function ask(act: () => Promise<void>) {
    setAsking(true)
    try {
      await act()
    } catch {
      // The dice did not load: a claim that fails has said so itself.
      toast(playCopy('rollFailed'))
    } finally {
      setAsking(false)
    }
  }

  const roll = () =>
    ask(async () => {
      const said = await rollDeterioration({ crawler, store, claim, rollFor, runId })
      if (said === null) return
      put(runId, said)
      recordPlayChange(said)
    })
  // A repair from before the roll is not taken back past it: the Bay would read
  // as Damaged for the roll, and the pool as one that could have paid.
  useEffect(() => {
    if (rolled) toast.dismiss(toastId(crawler.id))
  }, [rolled, crawler.id])
  // One Damaged by hand for this roll: never one that was Damaged before it. Repaired
  // since, such a Bay is Damaged with its button here, for its mark may be a repair undone.
  const markedSince = (now: Crawler) =>
    damagedBays(now).some(index => !damagedBefore.includes(index))
  const byHand = markedSince(crawler)

  /**
   * The Bay the roll leaves to pick, once: its claim, so it stays owed until
   * one is Damaged here, or (`null`) said to be Damaged on the sheet already.
   */
  const damage = (pick: { index: number; bay: string } | null) =>
    ask(async () => {
      const fresh = store.get('crawler', crawler.id) ?? crawler
      if (pick === null && !markedSince(fresh)) return
      const patch =
        pick === null ? {} : { crawlerBays: withBayDamaged(fresh.crawlerBays ?? [], pick.index) }
      if ((await claim('owed-bay', crawler.id, patch)) !== 'made' || pick === null) return
      const said = playDowntimeCopy('bayDamagedBy', { bay: pick.bay })
      put(runId, said)
      recordPlayChange(said)
    })

  // The words live in this browser's memory only: after a reload, say that the roll is made.
  const said = rolled ? (last ?? playDowntimeCopy('deteriorationDone')) : null

  return (
    <>
      <p className={HEAD}>{playDowntimeCopy('deteriorationTitle')}</p>
      {!rolled && (
        <div>
          <Button
            size="compact"
            variant="primary"
            disabled={!canWrite || asking}
            onClick={() => void roll()}
          >
            {playDowntimeCopy('rollDeterioration')}
          </Button>
        </div>
      )}
      {said !== null && (
        <p className="su-play-resolve__note" aria-live="polite">
          {said}
        </p>
      )}
      {bayOwed && (
        <>
          <p className="su-play-act__need">{playDowntimeCopy('chooseTheBay')}</p>
          <ul className="su-play-dt-lines" aria-label={playDowntimeCopy('chooseTheBay')}>
            {(crawler.crawlerBays ?? []).map((bay, i) => {
              const name = bayName(bay.bayRef)
              return bay.condition === 'damaged' ? null : (
                // biome-ignore lint/suspicious/noArrayIndexKey: two bays may share a ref
                <li key={`${bay.bayRef}-${i}`} className="su-play-dt-line">
                  <Button
                    size="mini"
                    disabled={!canWrite || asking}
                    onClick={() => void damage({ index: i, bay: name })}
                  >
                    {playDowntimeCopy('damageBay', { bay: name })}
                  </Button>
                </li>
              )
            })}
            {byHand && (
              <li className="su-play-dt-line">
                <Button
                  size="mini"
                  disabled={!canWrite || asking}
                  onClick={() => void damage(null)}
                >
                  {playDowntimeCopy('bayMarkedByHand')}
                </Button>
              </li>
            )}
          </ul>
        </>
      )}
    </>
  )
}

/** SP back for Scrap, 1 each (p.220); nothing at full SP. */
function RestoreSp({ crawler, canWrite, change }: LineProps) {
  const [want, setWant] = useState(1)
  const max = crawlerMaxSP(crawler)
  const now = resolvePoolStart(crawler.currentSP, max)
  const missing = max - now
  if (missing <= 0) return null
  const tl = crawler.techLevel
  const amount = Math.min(want, missing)
  const short = poolShortfall(crawler.scrapPool ?? {}, tl, amount)
  return (
    <li className="su-play-dt-line">
      <strong className={LINE_LABEL}>{playDowntimeCopy('crawlerSp')}</strong>
      <span className="su-play-dt-line__chips">
        <Stat size="mini" label={playDowntimeCopy('sp')} value={`${now}/${max}`} />
      </span>
      <Stat
        size="mini"
        label={playDowntimeCopy('spToRestore')}
        value={amount}
        min={1}
        max={missing}
        mode="edit"
        stepperLabel={playDowntimeCopy('spToRestore')}
        onChange={setWant}
      />
      <ShortNeed short={short} tl={tl} />
      <Button
        size="mini"
        disabled={!canWrite || short > 0}
        onClick={() =>
          change(
            fresh => {
              const paid = restoreSpPatch(fresh, amount)
              return (
                paid && {
                  patch: paid.patch,
                  takeBack: now => {
                    const left = resolvePoolStart(now.currentSP, crawlerMaxSP(now)) - amount
                    return left < 0
                      ? null
                      : {
                          scrapPool: refundDraws(now.scrapPool ?? {}, paid.draws),
                          currentSP: left
                        }
                  }
                }
              )
            },
            playDowntimeCopy('spRestored', { scrap: amount, tl })
          )
        }
      >
        {playDowntimeCopy('restoreSp', { scrap: amount, tl })}
      </Button>
    </li>
  )
}

/** Each damaged Bay, repaired for 5 Scrap (p.220). */
function DamagedBays({ crawler, canWrite, change }: LineProps) {
  const tl = crawler.techLevel
  const short = poolShortfall(crawler.scrapPool ?? {}, tl, BAY_REPAIR_COST)
  return (crawler.crawlerBays ?? []).map((bay, index) => {
    if (bay.condition !== 'damaged') return null
    const name = bayName(bay.bayRef)
    return (
      // biome-ignore lint/suspicious/noArrayIndexKey: two bays may share a ref
      <li key={`${bay.bayRef}-${index}`} className="su-play-dt-line">
        <strong className={LINE_LABEL}>{playDowntimeCopy('damagedBay', { bay: name })}</strong>
        <ShortNeed short={short} tl={tl} />
        <Button
          size="mini"
          disabled={!canWrite || short > 0}
          onClick={() =>
            change(
              fresh => {
                const pool = fresh.scrapPool ?? {}
                // The screen's price can be older than the pool: never repaired for less.
                if (poolShortfall(pool, fresh.techLevel, BAY_REPAIR_COST) > 0) return null
                if (fresh.crawlerBays?.[index]?.condition !== 'damaged') return null
                const paid = bayRepairPatch(pool, fresh.techLevel)
                const at = (bays: Crawler['crawlerBays'], condition: 'intact' | 'damaged') =>
                  (bays ?? []).map((b, i) => (i === index ? { ...b, condition } : b))
                return {
                  patch: { ...paid.crawlerPatch, crawlerBays: at(fresh.crawlerBays, 'intact') },
                  takeBack: now => {
                    const refund = { scrapPool: refundDraws(now.scrapPool ?? {}, paid.draws) }
                    // An upgrade since repairs every Bay for free (p.218), so this one stays whole.
                    if (now.techLevel > fresh.techLevel) return refund
                    return now.crawlerBays?.[index]?.condition === 'damaged'
                      ? null
                      : { ...refund, crawlerBays: at(now.crawlerBays, 'damaged') }
                  }
                }
              },
              playDowntimeCopy('bayRepaired', { bay: name, scrap: BAY_REPAIR_COST, tl })
            )
          }
        >
          {playDowntimeCopy('repairBay', { scrap: BAY_REPAIR_COST, tl })}
        </Button>
      </li>
    )
  })
}

/** A price the pool cannot pay: the press is off and this says why (r8 D1). */
function ShortNeed({ short, tl }: { short: number; tl: number }) {
  return short > 0 ? (
    <span className="su-play-act__need">{playDowntimeCopy('shortOfScrap', { short, tl })}</span>
  ) : null
}
