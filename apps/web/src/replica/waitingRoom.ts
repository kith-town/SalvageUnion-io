/**
 * The room a waiting write goes to (`outbox.ts`). A Game hidden with its
 * Kith.town campaign sends its units to the Training Bay, and takes them back
 * when it shows (kith.md §9), with no act of the player's: a write made on
 * either side of that follows its unit, or waits until it is known where it is.
 */

import { gameHidden, gamesShown } from './myGames'
import type { Table } from './replica'
import { gameScope, inTrainingBay, isHeld, rowsOf } from './replica'
import type { Room } from './roomSocket'
import { roomOf, roomOrStandIn } from './roomSocket'

/** The open room for a write made to `unitId` while it was in `gameId` (null: the Training Bay); null, wait. */
export function roomToSend(table: Table, unitId: string, gameId: string | null): Room | null {
  if (inTrainingBay(table, unitId)) return roomOrStandIn(gameHidden(gameId) ? null : gameId)
  if (gameId !== null) return roomOrStandIn(gameId)
  const games = gamesShown()
  const now = games?.find(id => rowsOf(gameScope(id), table).some(({ row }) => row.id === unitId))
  if (now !== undefined) return roomOrStandIn(now)
  // Gone from the Training Bay, and a Game not heard from yet may have it.
  if (!isHeld(table, unitId) && (games === null || games.some(id => roomOf(id) === null)))
    return null
  return roomOrStandIn(null)
}
