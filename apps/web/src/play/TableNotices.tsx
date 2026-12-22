/**
 * TableNotices — what a member's Games tell them wherever they are in the
 * app (play.md §19): mounted once, in the root route, above every screen,
 * Play's panes and tabs and the sheets alike.
 *
 * Per Game (the rooms' sockets are open site-wide, `RoomFeed`), one strip
 * (`TableNoticeStack.tsx`, r6 A1): the Stop Sign (which also renames the tab,
 * and turns Play's band, `PlayBar`), each proposal awaiting this player with
 * Accept and Decline, whose turn it is ("Your turn" with End my turn on the
 * seat that is up, "Razor is up" on every other seat of the Game, r6 A2), the
 * Mediator's newest alert, the table's news (a unit Down, a session or
 * Downtime starting, a Mediator's roll, r6 A3), "You now mediate" after a hand
 * over with its door, "Session live" with its door, then "Session ended"; and
 * a Game the viewer was removed from, which would otherwise just vanish. It
 * shows one and counts the rest. On a Play screen it stands under the bar
 * (`tableStripSlot.model.ts`) at one height, so nothing under it moves while it
 * speaks; with nothing to say it takes no room (r7 A2). Everywhere else it sits
 * at the window's foot, as a Reference page's does (`SessionBarIsland`), so it
 * pushes nothing down; on a wizard it stands on the action bar docked there
 * (`useTableStripFoot`). Offline it keeps what it last showed, marked Offline (r6
 * A14), under a row of its own that says to say it aloud (r8 A1).
 *
 * On a Campaign's own pages, and the sheet of any unit in it, it floats that
 * Campaign's Stop Sign too (`GameStopSign`): the one red button, the same on
 * every page and on every Kith.town site.
 *
 * Nothing here is a toast but the viewer losing the Mediator's role (r3 A4)
 * and what `useTableToasts` says. Any other act of someone else's is the
 * Feed's, and the strip's news when it matters to the whole table
 * (`tableNotices.model.ts`, the Feed's own source).
 */

import { gamePath, sheetPath } from 'game-domain/entityKinds'
import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { SkipLink } from '../components/app'
import { useOwnUnits } from '../lib/entities'
import { playCopy } from '../messages/play'
import { playSafetyCopy } from '../messages/play-safety'
import { roomCall, useGamesQuery, useViewerId } from '../replica/roomCalls'
import { useSync } from '../replica/syncContext'
import { hidesUnionBar } from '../shell/unionSlots'
/** The Mediator's screen, whose Propose dock says every answer (r5 B7). */
import { GameNotices } from './GameNotices'
import { gamePilots } from './play.model'
import { GameStopSign } from './StopSign'
import type { Notice } from './TableNoticeStack'
import { NoticeStack } from './TableNoticeStack'
import type { KnownGame } from './tableNotices.model'
import { gameOfPage, gamesGone, YOUR_TURN_ID } from './tableNotices.model'
import { focusYourTurn, useNoticesHeight } from './tableNoticesDom.model'
import { useScreenNotices, useTableStripFoot, useTableStripSlot } from './tableStripSlot.model'
import { useGameOfSheet } from './useGameOfSheet'

/** A Game the viewer was removed from, with when this screen learned of it. */
type GoneGame = KnownGame & { at: number }

export function TableNotices({ pathname }: { pathname: string }) {
  const measured = useNoticesHeight()
  const { status } = useSync()
  const person = useViewerId()
  const served = useGamesQuery('games.listMine', status === 'live' && person !== null ? {} : 'skip')
  // Offline, or while it reconnects, the strip and the Stop Sign keep the Games it last read (r6 A14).
  const lastGames = useRef(served)
  if (served !== undefined || person === null) lastGames.current = served
  const games = served ?? lastGames.current
  const slot = useTableStripSlot()
  const foot = useTableStripFoot()
  const screen = useScreenNotices()
  // A Game the viewer was in and is in no longer, not by their own doing (r2 B4).
  const known = useRef<readonly KnownGame[] | null>(null)
  const [gone, setGone] = useState<readonly GoneGame[]>([])
  useEffect(() => {
    if (games === undefined) return
    const now = games.map(game => ({ _id: game._id, name: game.name }))
    const lost = known.current === null ? [] : gamesGone(known.current, now)
    known.current = now
    if (lost.length === 0) return
    const at = Date.now()
    // One hidden with its Kith.town campaign is neither deleted nor left: nothing to say here.
    roomCall('games.memberships', {}).then(
      mine => {
        const still = new Set(mine.map(game => game.gameId))
        const ended = lost.filter(game => !still.has(game._id))
        if (ended.length > 0) setGone(prev => [...prev, ...ended.map(game => ({ ...game, at }))])
      },
      // Not known: asked again at the next read, rather than said wrongly.
      () => {
        known.current = [...(known.current ?? []), ...lost]
      }
    )
  }, [games])
  // Each Game's notices, as its own reads make them (`GameNotices`), for the one strip.
  const reported = useRef(new Map<string, readonly Notice[]>())
  const [, redraw] = useState(0)
  const report = useCallback((gameId: string, notices: readonly Notice[]) => {
    const sig = (list: readonly Notice[]) => list.map(n => n.sig).join('\n')
    const changed = sig(reported.current.get(gameId) ?? []) !== sig(notices)
    if (notices.length === 0) reported.current.delete(gameId)
    else reported.current.set(gameId, notices)
    if (changed) redraw(n => n + 1)
  }, [])
  // The viewer's own pilots, to tell which Game's pages this is (the replica holds the crew's too).
  const pilots = useOwnUnits('pilot')
  const sheetGame = useGameOfSheet(pathname)
  const inPlay = hidesUnionBar(pathname)
  // On a Play screen the strip stands under its bar, at one height (r6 A1).
  const fixed = inPlay && slot !== null
  // What the Play screen itself says there, solo too: the Heat Check due (r6 A6).
  const own = fixed ? screen : []
  if (own.length > 0 && (person === null || games === undefined || games.length === 0)) {
    return createPortal(
      <section className="su-table-notices" data-in-play="" aria-label={playCopy('tableNotices')}>
        <NoticeStack
          notices={own}
          fixed
          offline={status === 'offline' ? playCopy('stripOffline') : undefined}
        />
      </section>,
      slot as HTMLElement
    )
  }
  if (person === null || games === undefined || (games.length === 0 && gone.length === 0)) {
    return null
  }
  const pageGame =
    gameOfPage(
      pathname,
      games.map(game => ({
        id: game._id,
        root: gamePath(game._id),
        pilotRoots: gamePilots(pilots, game._id).map(pilot => sheetPath('pilot', pilot.id))
      }))
    ) ??
    games.find(game => game._id === sheetGame)?._id ??
    null
  const stops = games.find(game => game._id === pageGame)
  const removed = gone.map((game): Notice => {
    const title = playCopy('noLongerIn', { game: game.name })
    return {
      key: `gone:${game._id}`,
      kind: 'removed',
      rank: 'news',
      ts: game.at,
      title,
      body: playCopy('noLongerInBody'),
      dismiss: () => setGone(prev => prev.filter(g => g._id !== game._id)),
      sig: title
    }
  })
  const still = new Set(games.map(game => game._id))
  const theirs = [...reported.current].flatMap(([gameId, notices]) =>
    still.has(gameId) ? notices : []
  )
  const offline = status === 'offline'
  const strip = (
    <NoticeStack
      notices={[...removed, ...theirs, ...own]}
      fixed={fixed}
      offline={offline ? playCopy('stripOffline') : undefined}
    />
  )
  // Drawn in another element, the strip leaves this section holding nothing to
  // see (a skip link, the Games' readers), so it takes no box.
  const onBar = !inPlay && foot !== null
  const elsewhere = fixed || onBar
  return (
    <>
      <section
        ref={onBar ? undefined : measured}
        className={elsewhere ? undefined : 'su-table-notices'}
        data-at-foot={inPlay || onBar ? undefined : ''}
        data-print={inPlay ? undefined : 'hide'}
        aria-label={elsewhere ? undefined : playCopy('tableNotices')}
      >
        {/* The first Tab stop while it is the viewer's turn (r5 A17). */}
        {theirs.some(notice => notice.kind === 'turn') && (
          <SkipLink to={YOUR_TURN_ID} onFollow={focusYourTurn}>
            {playCopy('skipToYourTurn')}
          </SkipLink>
        )}
        {games.map(game => (
          <GameNotices
            key={game._id}
            gameId={game._id}
            gameName={game.name}
            mediator={game.mediator}
            viewerId={person}
            inPlay={inPlay}
            pathname={pathname}
            ownPage={pathname.replace(/\/$/, '') === gamePath(game._id)}
            elsewhere={pageGame !== null && pageGame !== game._id}
            report={report}
          />
        ))}
        {fixed
          ? createPortal(
              <section
                className="su-table-notices"
                data-in-play=""
                aria-label={playCopy('tableNotices')}
              >
                {/* Offline, its own row above the strip, never under it (r8 A1); the
                  Stop Sign's button says it to a screen reader (`StopSign`). */}
                {offline && games.length > 0 && (
                  <p className="su-table-notices__offline" aria-hidden="true">
                    {playSafetyCopy('offlineSayAloud')}
                  </p>
                )}
                {strip}
              </section>,
              slot
            )
          : onBar
            ? createPortal(
                <section
                  ref={measured}
                  className="su-table-notices"
                  aria-label={playCopy('tableNotices')}
                >
                  {strip}
                </section>,
                foot
              )
            : strip}
      </section>
      {stops !== undefined && (
        <GameStopSign
          key={stops._id}
          gameId={stops._id}
          gameName={stops.name}
          runs={stops.mediator}
        />
      )}
    </>
  )
}
