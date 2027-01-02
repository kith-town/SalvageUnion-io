/**
 * GameHearing — a player's own question on Overview: how they want to hear
 * about sessions, the kit's `<st-hear-how>`, the same on every game site.
 * Kith.town keeps the answer, one for every Campaign they are in there, so it
 * draws nothing for somebody who has answered.
 */

import type { HearingSend } from 'kithtown/kith/ui/react/hear-how'
import { HearHow } from 'kithtown/kith/ui/react/hear-how'
import { useCallback } from 'react'
import { failureMessage } from '../../lib/connection/useServerAction'
import { playKithCopy } from '../../messages/play-kith'
import { roomCall } from '../../replica/roomCalls'

export function GameHearing({ gameId }: { gameId: string }) {
  // The same function while the Game is the same: a new one reads again.
  const send = useCallback<HearingSend>(
    by =>
      roomCall('kith.hearing', {
        gameId,
        // Their reminders are in their own time.
        ...(by === null ? {} : { by, timezone: Intl.DateTimeFormat().resolvedOptions().timeZone })
      }).catch(error => {
        throw new Error(failureMessage(error, playKithCopy('hearingUnsaved')))
      }),
    [gameId]
  )
  return <HearHow send={send} />
}
