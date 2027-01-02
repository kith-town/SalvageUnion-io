/**
 * useAbsences — who is out of a Game's session, for its Mediator on a
 * player's sheet: read as it opens, once a minute while they look at it, and
 * as they come back to it. One answer for each Game, so a pilot's sheet and
 * its Mech's tab never disagree. The Worker checks each roll again
 * (`worker/shared/absences.ts`).
 */

import { useEffect } from 'react'
import { useServerAction } from '../../lib/connection/useServerAction'
import { createStore } from '../../lib/createStore'
import { buildSheetCopy } from '../../messages/build-sheet'
import type { GameCallArgs, GameCallResult } from '../../replica/roomCalls'
import { roomCall } from '../../replica/roomCalls'
import { RoomDeclined } from '../../replica/roomSocket'
import { useSync } from '../../replica/syncContext'

type Said = GameCallResult<'absences.read'>

const NOBODY: Said = { out: [], byHand: false }

/** How often an open sheet asks again, while it is looked at. */
const ASKED_AGAIN_MS = 60_000

/** What each Game last answered. */
const useAnswers = createStore<{ said: Readonly<Record<string, Said>> }>({ said: {} })

const hear = (gameId: string, answer: Said): void =>
  useAnswers.setState(({ said }) => ({ said: { ...said, [gameId]: answer } }))

/** Marks begun and ended: a read that one overlaps may be from before it, and is let go. */
let marks = 0

async function read(gameId: string): Promise<void> {
  const before = marks
  try {
    const answer = await roomCall('absences.read', { gameId })
    if (marks === before) hear(gameId, answer)
  } catch (error) {
    // A no (they aren't its Mediator now, Kith.town can't say) closes the rolls. An ask lost on
    // the way changes nothing.
    if (error instanceof RoomDeclined && marks === before) hear(gameId, NOBODY)
  }
}

async function mark(args: GameCallArgs<'absences.mark'>): Promise<void> {
  marks += 1
  try {
    hear(args.gameId, await roomCall('absences.mark', args))
  } finally {
    marks += 1
  }
}

export function useAbsences(gameId: string | null) {
  const said = useAnswers(s => (gameId === null ? undefined : s.said[gameId])) ?? NOBODY
  const live = useSync().status === 'live'
  useEffect(() => {
    if (gameId === null || !live) return
    const again = () => {
      if (document.visibilityState === 'visible') void read(gameId)
    }
    again()
    const timer = setInterval(again, ASKED_AGAIN_MS)
    document.addEventListener('visibilitychange', again)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', again)
    }
  }, [gameId, live])
  const marking = useServerAction(mark, {
    failure: buildSheetCopy('couldNotMarkOut'),
    toastId: 'sheet-out'
  })
  return { ...said, mark: marking.run }
}
