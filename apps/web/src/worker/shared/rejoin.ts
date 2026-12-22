/**
 * Rejoining a Game brings back what a removal took (r6 C7, `rooms/game/rejoin.ts`):
 * the units handed to the player's Training Bay go back to the Game, together
 * where they can (a pilot and their mech arrive still assigned), else each on
 * its own, and one no longer there (deleted, moved) stays where it is. The
 * room then gives back the pre-gens it kept and tells the table.
 */

import type { GameActAnswer } from '../../rooms/game/acts'
import type { LeftUnits } from '../../rooms/game/rejoin'
import { LEAVING } from '../../rooms/game/units'
import type { UnitHome } from '../../rooms/handoff'
import { handOff, handOffTogether } from '../../rooms/handoff'
import type { GameRoomStub } from '../roomStubs'

/** A room's own no (its class is lost over RPC), not a miss or a move still settling. */
const refused = (error: unknown) =>
  error instanceof Error && error.name === 'RoomRefusal' && error.message !== LEAVING

export async function bringBack(
  room: GameRoomStub,
  account: UnitHome,
  gameId: string,
  actor: string,
  newId: () => string,
  /**
   * `quiet`, a hidden Game shown again: the table is not told, and a unit that
   * could not come just now stays owed, thrown for the caller to ask again.
   */
  opts: { quiet?: true } = {}
): Promise<void> {
  const owed: GameActAnswer<LeftUnits> = await room.act(actor, 'returning', undefined as never)
  if (!owed.ok || (owed.value.moved.length === 0 && owed.value.kept.length === 0)) return
  const game = room as unknown as UnitHome
  const to = { kind: 'game', gameId } as const
  const move = (unitId: string) => ({ leaseId: newId(), unitId, actor, to, at: Date.now() })
  let moved: string[] = []
  try {
    await handOffTogether(account, game, owed.value.moved.map(move))
    moved = owed.value.moved
  } catch {
    for (const unitId of owed.value.moved) {
      try {
        await handOff(account, game, move(unitId))
        moved.push(unitId)
      } catch (error) {
        if (opts.quiet && !refused(error)) throw error
        // Gone from the Training Bay, or refused: it stays where it is.
      }
    }
  }
  await room.act(actor, 'returned', { moved, ...opts })
}
