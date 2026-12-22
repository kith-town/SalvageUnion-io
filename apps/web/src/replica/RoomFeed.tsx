/**
 * The replica's feed (ADR-064): a socket on the player's account room and one
 * on each of their Games' rooms, each folded into its own scope
 * (`roomSocket.ts`). Mounted by `ReplicaSync` while live. A socket is signed
 * in by the session cookie on its upgrade, and the player's Games are the
 * Worker's `games.listMine`. A socket that never opens, again and again, has
 * the session asked whether it lapsed (`askWhetherLapsed`).
 */

import { useEffect, useRef } from 'react'
import { toast } from '../components/containers/toast'
import { sessionLapsed, signIn, useMyPerson } from '../lib/auth/session'
import { useAssignmentNotices } from '../lib/games/assignmentNotices'
import { hereInApp } from '../lib/hereInApp'
import { sharedCopy } from '../messages/components-shared'
import { accountSocketPath, gameSocketPath } from '../rooms/routes'
import { holdGames } from './myGames'
import { gameScope, serve, TABLES } from './replica'
import { roomCall, useGamesQuery } from './roomCalls'
import { beforeReopening, onRoomRefused, openRoom } from './roomSocket'
import { forgetTableState } from './tableState'

function GameFeed({ gameId }: { gameId: string }) {
  useEffect(() => openRoom(gameSocketPath(gameId), gameScope(gameId), gameId), [gameId])
  useAssignmentNotices(gameId)
  return null
}

/**
 * A room refused this tab's socket again and again: the session is asked
 * whether it still stands. Lapsed, the page is signed out (which closes every
 * socket, so nothing retries) and the player is told, with the way back in.
 */
function askWhetherLapsed(): Promise<void> {
  return sessionLapsed().then(lapsed => {
    if (!lapsed) return
    toast(sharedCopy('signInLapsed'), {
      id: 'session-lapsed',
      action: { label: sharedCopy('signInAgain'), onClick: () => signIn(hereInApp()) }
    })
  })
}

export function RoomFeed() {
  const person = useMyPerson()
  const games = useGamesQuery('games.listMine', {})
  useEffect(() => onRoomRefused(() => void askWhetherLapsed()), [])
  // The site may have moved people to their account ids since: asked before a room says who holds what.
  useEffect(() => beforeReopening(askWhetherLapsed), [])
  useEffect(() => {
    if (person === null) return
    return openRoom(accountSocketPath(), 'account')
  }, [person])
  // A Game the player is no longer in: its room's rows are not theirs now.
  // Offline the feed unmounts and every row stays, as the device kept it.
  const was = useRef<readonly string[]>([])
  useEffect(() => {
    if (games === undefined) return
    const now = games.map(g => g._id)
    for (const gameId of was.current) {
      if (now.includes(gameId)) continue
      serve(gameScope(gameId), TABLES, [])
      forgetTableState(gameScope(gameId))
    }
    was.current = now
    // One missing may be hidden with its Kith.town campaign, not ended or left: nothing
    // that waits is let go until the Worker has said which, and never on a failed ask.
    holdGames(null)
    let stale = false
    roomCall('games.memberships', {}).then(
      mine => {
        if (stale) return
        const ids = (hidden: boolean) =>
          mine.filter(game => game.hidden === hidden).map(game => game.gameId)
        // Both from the one read: `games` may be from before one was hidden, or shown.
        holdGames(ids(false), ids(true))
      },
      () => undefined
    )
    return () => {
      stale = true
    }
  }, [games])
  useEffect(() => () => holdGames(null), [])
  if (person === null) return null
  return (
    <>
      {games?.map(game => (
        <GameFeed key={`${person}:${game._id}`} gameId={game._id} />
      ))}
    </>
  )
}
