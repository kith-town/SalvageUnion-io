/**
 * useGameRolls — a Game's rolls as far back as the reader has asked
 * (`changeLog.rolls`): the newest page on arrival and again whenever the room's
 * events hold a new roll, and the page before it on `older`. Undefined until
 * the first page.
 */

import { useEffect, useState } from 'react'
import { useServerAction } from '../../lib/connection/useServerAction'
import { playGamesCopy } from '../../messages/play-games'
import { useAwaited } from '../../replica/awaited'
import { onRoomOpen } from '../../replica/roomSocket'
import { useTableAct, useTableRead } from '../../replica/useTable'
import type { RollLine, RollsPage } from '../../rooms/game/rolls'

/** Both lists as one, newest first: `fresh` says what a roll in both says now. */
function together(fresh: readonly RollLine[], held: readonly RollLine[]): RollLine[] {
  const ids = new Set(fresh.map(roll => roll.id))
  return [...fresh, ...held.filter(roll => !ids.has(roll.id))].sort((a, b) => b.at - a.at)
}

/** The newest page over what is held; alone where rolls between the two were missed. */
export function withNewest(held: RollsPage | undefined, page: RollsPage): RollsPage {
  if (held === undefined) return page
  const ids = new Set(held.rolls.map(roll => roll.id))
  if (page.more && !page.rolls.some(roll => ids.has(roll.id))) return page
  return { rolls: together(page.rolls, held.rolls), more: page.more && held.more }
}

export function useGameRolls(gameId: string) {
  const read = useTableAct('changeLog.rolls', gameId)
  const events = useTableRead('changeLog.events', { gameId })
  // By number and last to land: two at once can arrive out of the order they were made in.
  const made = events?.filter(event => event.kind === 'roll')
  const newest = made && `${made.length}:${made.at(-1)?._id}:${made[0]?._id}`
  const [held, setHeld] = useState<RollsPage | undefined>(undefined)
  const [unread, setUnread] = useState(false)
  const [opens, setOpens] = useState(0)
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new roll, and a room that opens, ask again
  useEffect(() => {
    if (newest === undefined) return
    let live = true
    let stop: (() => void) | undefined
    read({}).then(
      page => {
        if (!live) return
        setUnread(false)
        setHeld(before => withNewest(before, page))
      },
      () => {
        if (!live) return
        setUnread(true)
        stop = onRoomOpen(() => setOpens(n => n + 1))
      }
    )
    return () => {
      live = false
      stop?.()
    }
  }, [read, newest, opens])
  // One that can't be read holds nothing else on the page.
  useAwaited(held === undefined && !unread)
  const more = useServerAction(
    async () => {
      const oldest = held?.rolls.at(-1)
      if (oldest === undefined) return
      const page = await read({ after: { at: oldest.at, id: oldest.id } })
      setHeld(now => ({ rolls: together(now?.rolls ?? [], page.rolls), more: page.more }))
    },
    { failure: playGamesCopy('rollsUnread'), toastId: 'game-rolls', reads: true }
  )
  return { held, older: () => void more.run(), busy: more.pending }
}
