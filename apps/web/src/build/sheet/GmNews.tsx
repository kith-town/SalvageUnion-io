/**
 * GmNews — over a player's own pilot or mech, what their Mediator changed on
 * it while they were away: the kit's `<st-gm-edits>`, the same on every game
 * site (games.md §4). Read from the unit's log as the sheet opens; what was
 * seen is kept in this browser. A vital changed while they look at the sheet is a
 * toast already (`useTableToasts`), so it is not said here too.
 */

import { sawGmEdits, unseenGmEdits } from 'kithtown/saving/browser'
import { GmEdits } from 'kithtown/ui/react/gm-edits'
import type { CSSProperties, ReactNode } from 'react'
import { useContext, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { tokens } from '../../components/index'
import { useMyPerson } from '../../lib/auth/session'
import { GM_EDITS_SEEN_KEY as SEEN } from '../../lib/gmEditsSeen'
import { playSafetyCopy } from '../../messages/play-safety'
import { gameScope } from '../../replica/replica'
import { onRoomOpen, roomOf } from '../../replica/roomSocket'
import { readTableState, subscribeTableState } from '../../replica/tableState'
import type { TableEvent } from '../../rooms/game/events'
import type { EntityLogRow } from '../../rooms/ops'
import type { GmEdit } from './gmNews.model'
import { allToasted, gmEditsOf, namesOfNews } from './gmNews.model'
import { SheetBannerContext } from './readOnlyBanner.model'

/** Clear of the header over it and the sheet's band under it. */
const LINE = { paddingBlock: tokens.space[8] } satisfies CSSProperties

/** An edit newer than this as it arrives was made while they looked on. */
const JUST_NOW_MS = 60_000

/** The newest line of the Game's events that says this unit was edited for the viewer. */
function lastEdit(gameId: string, unitId: string, viewerId: string | null): string {
  const events = readTableState(gameScope(gameId), 'events') as readonly TableEvent[] | undefined
  const mine = (events ?? []).filter(
    event => event.standIn === viewerId && event.vital?.unitId === unitId
  )
  const newest = mine.reduce((ts, event) => Math.max(ts, event.ts), 0)
  return newest === 0 ? '' : String(newest)
}

export function GmNews({
  unitId,
  gameId,
  onSeeLog,
  children
}: {
  unitId: string
  /** The Game it is in; null where nobody else could have edited it. */
  gameId: string | null
  onSeeLog: () => void
  children: ReactNode
}) {
  const outer = useContext(SheetBannerContext)
  const viewerId = useMyPerson()
  const live = useSyncExternalStore(subscribeTableState, () =>
    gameId === null ? '' : lastEdit(gameId, unitId, viewerId)
  )
  const [news, setNews] = useState<GmEdit[]>([])
  /** Every edit the last answer held: what pressing either button has seen. */
  const held = useRef<readonly GmEdit[]>([])
  const shown = useRef(false)
  shown.current = news.length > 0
  const asked = useRef<string | null>(null)
  const [opens, setOpens] = useState(0)
  // biome-ignore lint/correctness/useExhaustiveDependencies: an edit that lands, and a room that opens, ask again
  useEffect(() => {
    if (gameId === null) {
      setNews([])
      return
    }
    let current = true
    let stop: (() => void) | undefined
    const again = () => {
      stop = onRoomOpen(() => setOpens(n => n + 1))
    }
    const room = roomOf(gameId)
    if (room === null) again()
    else
      room.act('changeLog.forEntity', { entityId: unitId }).then(
        answer => {
          if (!current) return
          const rows = answer as EntityLogRow[]
          const edits = gmEditsOf(rows)
          held.current = edits
          const unseen = unseenGmEdits(SEEN, unitId, edits)
          const toasted =
            allToasted(unseen) &&
            !shown.current &&
            asked.current === unitId &&
            document.visibilityState === 'visible' &&
            Date.now() - Number(live) < JUST_NOW_MS
          asked.current = unitId
          if (toasted) sawGmEdits(SEEN, unitId, edits)
          // Taken back since, or off the end of the log: nothing to say here, so the header counts none.
          else if (namesOfNews(unseen).length === 0)
            // The log's oldest row, and no newer one of the player's: a fast clock here would hide the next edit.
            sawGmEdits(SEEN, unitId, [...edits, ...rows.slice(-1)])
          setNews(toasted ? [] : unseen)
        },
        () => current && again()
      )
    return () => {
      current = false
      stop?.()
    }
  }, [gameId, unitId, live, opens])
  const seen = () => {
    sawGmEdits(SEEN, unitId, held.current)
    setNews([])
  }
  const changes = namesOfNews(news)
  return (
    <SheetBannerContext.Provider
      value={
        changes.length === 0 ? (
          outer
        ) : (
          <>
            {outer}
            <div className="su-sheet-gutter" style={LINE} data-print="hide">
              <GmEdits
                changes={changes}
                runner={playSafetyCopy('runner')}
                onStSee={() => {
                  seen()
                  onSeeLog()
                }}
                onStSeen={seen}
              />
            </div>
          </>
        )
      }
    >
      {children}
    </SheetBannerContext.Provider>
  )
}
