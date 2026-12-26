/**
 * StopBands — the raised Stop Signs of a signed-in reader's Campaigns on a
 * page of the Reference, which has no app around it: the connection, the
 * Campaigns they are in, a band for each sign that is up (`StopBand`), and the
 * toasts that say when one could not be lifted.
 * `StopBandIsland` loads it, only for someone who is in a Campaign.
 */

import { useEffect, useRef } from 'react'
import { ToasterMount } from '../components/index'
import { useMyPerson } from '../lib/auth/session'
import { gameScope } from '../replica/replica'
import { useGamesQuery } from '../replica/roomCalls'
import { openRoom } from '../replica/roomSocket'
import { SyncProvider } from '../replica/SyncProvider'
import { useSync } from '../replica/syncContext'
import { gameSocketPath } from '../rooms/routes'
import { StopBand } from './StopBand'

function Bands() {
  const { status } = useSync()
  const person = useMyPerson()
  const served = useGamesQuery('games.listMine', status === 'live' ? {} : 'skip')
  // A dropped connection keeps the last ones up: a sign is not lifted by losing the line.
  const last = useRef(served)
  if (served !== undefined || person === null) last.current = served
  const games = served ?? last.current
  return games?.map(game => <GameBand key={game._id} gameId={game._id} gameName={game.name} />)
}

/** A Campaign's band, over its room's own socket: no app feeds the page here (`RoomFeed`). */
function GameBand({ gameId, gameName }: { gameId: string; gameName: string }) {
  useEffect(() => openRoom(gameSocketPath(gameId), gameScope(gameId), gameId), [gameId])
  return <StopBand gameId={gameId} gameName={gameName} />
}

export function StopBands() {
  return (
    <SyncProvider>
      <Bands />
      <ToasterMount />
    </SyncProvider>
  )
}
