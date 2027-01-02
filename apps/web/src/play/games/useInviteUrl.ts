/**
 * useInviteUrl: a Campaign's invite link for its Mediator, or why there is none
 * (a linked Campaign may take nobody just now). Undefined until read. Read again when the room
 * changes, so a link made new in the ⋯ menu takes the old one's place.
 */

import { useEffect, useState, useSyncExternalStore } from 'react'
import { failureMessage } from '../../lib/connection/useServerAction'
import { inviteUrl } from '../../lib/games/inviteLink'
import { playGamesCopy } from '../../messages/play-games'
import { roomCall } from '../../replica/roomCalls'
import { roomChangeCount, subscribeRoomChanges } from '../../replica/roomChanges'
import { RoomDeclined } from '../../replica/roomSocket'
import { useSync } from '../../replica/syncContext'

type Invite = { url: string } | { why: string }

/** Asks nothing while `gameId` is null. */
export function useInviteUrl(gameId: string | null): Invite | undefined {
  const live = useSync().status === 'live'
  const changes = useSyncExternalStore(subscribeRoomChanges, roomChangeCount)
  const [invite, setInvite] = useState<Invite>()
  // biome-ignore lint/correctness/useExhaustiveDependencies: `changes` asks again after a change
  useEffect(() => {
    if (!live || gameId === null) return
    let current = true
    // Not `useGamesCall`, which counts as a change itself.
    roomCall('invites.link', { gameId }).then(
      token => current && setInvite({ url: inviteUrl(token) }),
      error => {
        if (!current) return
        const why = failureMessage(error, playGamesCopy('inviteLinkMissing'))
        // A call that failed says nothing of the link it had: only a refusal does.
        setInvite(had => (had && !(error instanceof RoomDeclined) ? had : { why }))
      }
    )
    return () => {
      current = false
    }
  }, [gameId, live, changes])
  return invite
}
