/**
 * A Game hidden with its Kith.town campaign (`./shared/kithAway.ts`):
 * `GameRoom.sendHome`, in its own module so `rooms.ts` keeps its room. Each
 * member's own pilots and mechs go to their Training Bay by the handoff every
 * move makes, noted so they come back; the room keeps everything else.
 */
import type { GameRoomLogic } from '../rooms/game/gameRoomLogic'
import type { UnitHome } from '../rooms/handoff'
import { handOffTogether } from '../rooms/handoff'
import { accountHome } from './roomStubs'

/** A member's units leave `room` for their Training Bay together, so a pilot and their mech arrive paired. */
export async function handedHome(
  room: UnitHome,
  userId: string,
  unitIds: readonly string[],
  at: number
): Promise<void> {
  const to = { kind: 'account', userId } as const
  await handOffTogether(
    room,
    accountHome(userId),
    unitIds.map(unitId => ({ leaseId: crypto.randomUUID(), unitId, actor: userId, to, at }))
  )
}

/**
 * Hand every member's units home, one departure each. One that fails stops
 * nobody else's, and throws at the end: asked again, it moves what is still
 * here (a half-made move is settled first by the alarm the room's own `offer` sets).
 */
export async function sentHome(logic: GameRoomLogic, room: UnitHome): Promise<void> {
  const failed: unknown[] = []
  const at = Date.now()
  for (const [userId, unitIds] of logic.roster.goingHome(at)) {
    await handedHome(room, userId, unitIds, at).catch(error => failed.push(error))
  }
  if (failed.length > 0) throw failed[0]
}
