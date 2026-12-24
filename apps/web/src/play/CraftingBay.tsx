/**
 * CraftingBay — a crawler's Crafting Bay with its controls (r6 D5, Core Book
 * p.222), opened in the bay's detail on the crawler's sheet (`BayCraft`): find
 * a Mech Chassis, System or Module of the crawler's Tech Level or lower (a
 * Research Engineer makes one a level higher each Downtime, p.216, which the
 * line says and the table counts). Craft spends its Salvage Value in Scrap of
 * its Tech Level or higher from the pool, then mounts it on the mech or stores
 * it in the hold (a Chassis is only stored). Short, it is off and says how much
 * is missing.
 */

import '../styles/play/play.css'
import type { Crawler } from 'game-domain/schemas/crawler'
import type { Mech } from 'game-domain/schemas/mech'
import type { ReactNode } from 'react'
import { useState } from 'react'
import { Button, Mention, SearchField, Stat, toast } from '../components/index'
import { mountTakenBack } from '../lib/cargo/mountsBack'
import { askWrite, runWrite } from '../lib/runWrite'
import { loadoutTurn, scrapTurn, writeInTurn } from '../lib/writeInTurn'
import { componentsCopy } from '../messages/components'
import { libCargoCopy } from '../messages/lib-cargo'
import { playCopy } from '../messages/play'
import { playDowntimeCopy } from '../messages/play-downtime'
import { PLAY_TXN, PLAY_UNDO } from '../replica/provenance'
import type { Crafted, Ware } from './craftTrade.model'
import { craftUpdates, findCraftables, shortOf, uncraftUpdates } from './craftTrade.model'
import type { PlayStore } from './play.model'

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

/** The bay's search and Craft. */
export function CraftingBay({
  crawler,
  mech,
  store,
  canWrite
}: {
  crawler: Crawler
  mech: Mech | null
  store: PlayStore
  canWrite: boolean
}) {
  const [query, setQuery] = useState('')
  const [note, setNote] = useState<string | null>(null)
  const found = findCraftables(crawler.techLevel, query, crawler.type)
  const [crafting, setCrafting] = useState(false)
  const isResearch = (ware: Ware) => ware.tl > crawler.techLevel
  const pool = crawler.scrapPool ?? {}

  /** One craft at a time. */
  async function press(ware: Ware, install: boolean) {
    setCrafting(true)
    try {
      await craft(ware, install)
    } finally {
      setCrafting(false)
    }
  }

  /** In the crawler's Scrap's turn, and first the Mech's loadout's where the craft is on one. */
  function inTurn<T>(mechId: string | null, write: () => Promise<T>): Promise<T> {
    const paid = () => writeInTurn(scrapTurn(crawler.id), write)
    return mechId === null ? paid() : writeInTurn(loadoutTurn(mechId), paid)
  }

  /** True once the craft has landed. */
  const craft = (ware: Ware, install: boolean): Promise<boolean> =>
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
        await store.transfer({ updates: done.updates }, PLAY_TXN)
        const where =
          done.crafted.mechId !== null && freshMech ? freshMech.name : playCopy('craftStorageBay')
        const said = playCopy('crafted', {
          name: ware.name,
          scrap: ware.price,
          tl: ware.tl,
          where
        })
        setNote(said)
        toast(said, {
          id: `craft:${crawler.id}`,
          action: { label: componentsCopy('undo'), onClick: () => uncraft(done.crafted) }
        })
        return true
      })
    )

  /** The craft's Undo: its Scrap back in the pool and the item off, as one batch. */
  function uncraft(crafted: Crafted) {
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
            const off = !canWrite || short > 0 || crafting
            return (
              <WareLine
                key={`${ware.kind}:${ware.slug}`}
                ware={ware}
                chip={isResearch(ware) ? playDowntimeCopy('researchEngineer') : undefined}
              >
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
