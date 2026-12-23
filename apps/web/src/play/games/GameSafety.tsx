/**
 * GameSafety — a Game's Safety tab, for its Mediator and its crew alike: the
 * kit's `<st-safety>`, the same on every Kith.town site. Kith.town keeps the
 * lines and veils, the codes of conduct and the suggestions (`kith.safety`,
 * ADR-070); the Stop Sign's button floats on the page already (`GameStopSign`).
 */

import type { SafetySend } from 'kithtown/kith/ui/react/safety'
import { Safety } from 'kithtown/kith/ui/react/safety'
import { useCallback } from 'react'
import { failureMessage } from '../../lib/connection/useServerAction'
import { playGamesCopy } from '../../messages/play-games'
import { playSafetyCopy } from '../../messages/play-safety'
import { roomCall } from '../../replica/roomCalls'
import { WritesBlockedOffline } from '../../replica/sync'

/** What the tab says when a call fails: a refusal in its own words, a defect never in its text. */
function failed(error: unknown, reading: boolean): never {
  const failure = playSafetyCopy(reading ? 'toolsUnread' : 'toolsUnsaved')
  const unread = reading && error instanceof WritesBlockedOffline && error.reason === 'unanswered'
  throw new Error(unread ? failure : failureMessage(error, failure))
}

export function GameSafety({ gameId, mediator }: { gameId: string; mediator: boolean }) {
  // The same function while the Game is the same: a new one reads again.
  const send = useCallback<SafetySend>(
    change =>
      roomCall('kith.safety', { gameId, change }).catch(error => failed(error, change == null)),
    [gameId]
  )
  return (
    <section aria-label={playGamesCopy('tabSafety')}>
      <Safety runner={playSafetyCopy('runner')} runs={mediator} send={send} />
    </section>
  )
}
