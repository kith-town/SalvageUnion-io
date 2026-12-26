/**
 * TableNotices — what a member's Games tell them wherever they are in the app:
 * mounted once, in the root route, above every screen. One strip for them all
 * (`TableNoticeStack`): each Game's hand over (`GameNotices`),
 * and a Game the viewer was removed from, which would otherwise just vanish.
 * It stands at the window's foot, or on the page's docked bar where it has one
 * (`tableStripSlot.model.ts`). Offline it keeps what it last showed, marked
 * Offline (r6 A14). A raised Stop Sign is a band of its own under the header
 * (`StopBand`); the button that raises it floats on a Game's pages and the
 * sheets in it.
 */

import { gamePath, sheetPath } from 'game-domain/entityKinds'
import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useMyPerson } from '../lib/auth/session'
import { useOwnUnits } from '../lib/entities'
import { playCopy } from '../messages/play'
import { roomCall, useGamesQuery } from '../replica/roomCalls'
import { useSync } from '../replica/syncContext'
import { GameNotices } from './GameNotices'
import { gamePilots } from './play.model'
import { StopBand } from './StopBand'
import { GameStopSign } from './StopSign'
import type { Notice } from './TableNoticeStack'
import { NoticeStack } from './TableNoticeStack'
import type { KnownGame } from './tableNotices.model'
import { gameOfPage, gamesGone } from './tableNotices.model'
import { useNoticesHeight } from './tableNoticesDom.model'
import { useTableStripFoot } from './tableStripSlot.model'
import { useGameOfSheet } from './useGameOfSheet'

/** A Game the viewer was removed from, with when this screen learned of it. */
type GoneGame = KnownGame & { at: number }

export function TableNotices({ pathname }: { pathname: string }) {
  const measured = useNoticesHeight()
  const { status } = useSync()
  const person = useMyPerson()
  const served = useGamesQuery('games.listMine', status === 'live' && person !== null ? {} : 'skip')
  // Offline, or while it reconnects, the strip and the Stop Sign keep the Games it last read (r6 A14).
  const lastGames = useRef(served)
  if (served !== undefined || person === null) lastGames.current = served
  const games = served ?? lastGames.current
  const foot = useTableStripFoot()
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
      notices={[...removed, ...theirs]}
      offline={offline ? playCopy('stripOffline') : undefined}
    />
  )
  // Drawn on the page's bar, the strip leaves this section holding nothing to
  // see (the Games' readers), so it takes no box.
  const onBar = foot !== null
  return (
    <>
      {games.map(game => (
        <StopBand key={game._id} gameId={game._id} gameName={game.name} />
      ))}
      <section
        ref={onBar ? undefined : measured}
        className={onBar ? undefined : 'su-table-notices'}
        data-at-foot={onBar ? undefined : ''}
        data-print="hide"
        aria-label={onBar ? undefined : playCopy('tableNotices')}
      >
        {games.map(game => (
          <GameNotices
            key={game._id}
            gameId={game._id}
            gameName={game.name}
            mediator={game.mediator}
            viewerId={person}
            ownPage={pathname.replace(/\/$/, '') === gamePath(game._id)}
            report={report}
          />
        ))}
        {onBar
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
