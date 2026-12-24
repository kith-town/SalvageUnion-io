/**
 * Somebody comes off a Game: their units go home first, so nothing is ever deleted, then the
 * roster forgets them and their account room drops the Game. By their own act or the Mediator's
 * (`GameRoom.dismiss`), or as Kith.town's copy no longer has them (`GameRoom.keep`).
 */

import type { GameActAnswer } from '../rooms/game/acts'
import type { KeptRoster } from '../rooms/game/copied'
import { followCopy, isNewest } from '../rooms/game/copied'
import type { TableEvent } from '../rooms/game/events'
import type { GameRoomLogic } from '../rooms/game/gameRoomLogic'
import { answerOrRefuse, answerOrRefuseLater } from '../rooms/refusal'
import { handedHome } from './hiding'
import { accountHome } from './roomStubs'

/** What a Game's room does around a leaving. */
type Leaving = {
  gameId: () => string
  /** Sets the alarm that settles a leaving cut off midway. */
  settleLater: () => Promise<void>
}

/**
 * Hand `unitIds` to `userId`'s Builder, together, so a pilot and their mech arrive still assigned
 * to each other, then forget them, `unless` the room learned otherwise meanwhile.
 */
async function cameOff(
  logic: GameRoomLogic,
  { gameId, settleLater }: Leaving,
  { userId, unitIds, at }: { userId: string; unitIds: string[]; at: number },
  { told, unless }: { told?: () => TableEvent; unless?: () => boolean } = {}
): Promise<TableEvent[]> {
  await settleLater()
  await handedHome(logic.transit, userId, unitIds, at)
  if (unless?.()) return []
  const events = told ? [told()] : []
  logic.forget(userId, at)
  await accountHome(userId).leftGame(gameId())
  return events
}

/** `userId` leaves, or `actor`, the Mediator, takes them off. The table's lines, or the room's no. */
export async function dismissedFrom(
  logic: GameRoomLogic,
  room: Leaving,
  actor: string,
  userId: string
): Promise<GameActAnswer<TableEvent[]>> {
  const at = Date.now()
  const leaving = answerOrRefuse(() => logic.roster.leaving(actor, userId, at))
  if (!leaving.ok) return leaving
  // The table is told of a removal, as it was of the joining (r3 A4); leaving is one's own.
  const told = actor === userId ? {} : { told: () => logic.events.removed(actor, userId, at) }
  return answerOrRefuseLater(() =>
    cameOff(logic, room, { userId, unitIds: leaving.value, at }, told)
  )
}

/**
 * Follow Kith.town's copy (`rooms/game/copied.ts`), unless a newer one was followed already.
 * Throws when somebody's units can't go home just now, and is asked again. The table's lines,
 * or null when nothing changed.
 */
export async function keptAs(
  logic: GameRoomLogic,
  room: Leaving & { changed: () => void },
  copy: KeptRoster,
  at: number
): Promise<TableEvent[] | null> {
  if (!isNewest(logic, copy.number)) return null
  const lines = followCopy(logic, copy, at)
  if (lines !== null) room.changed()
  const gone: TableEvent[] = []
  let went = false
  for (const { userId, removed } of copy.goes) {
    if (!isNewest(logic, copy.number)) break
    if (logic.store.member(userId) === null || userId === copy.mediator) continue
    went = true
    const unitIds = logic.roster.letGo(copy.mediator, userId, removed, at)
    gone.push(
      ...(await cameOff(
        logic,
        room,
        { userId, unitIds, at },
        {
          unless: () => !isNewest(logic, copy.number),
          ...(removed ? { told: () => logic.events.removed(copy.mediator, userId, at) } : {})
        }
      ))
    )
  }
  return lines === null && !went ? null : [...(lines ?? []), ...gone]
}
