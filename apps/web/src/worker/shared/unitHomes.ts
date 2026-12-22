/**
 * What the Games' calls (`./gameCalls.ts`) ask of a room: one act as the
 * player, and where a unit of theirs lives, for a move between rooms.
 */

import type { EntityKind } from 'game-domain/entityKinds'
import type { GameActAnswer, GameActArgs, GameActName, GameActResult } from '../../rooms/game/acts'
import type { HomeAddress, UnitHome } from '../../rooms/handoff'
import { RoomRefusal } from '../../rooms/refusal'
import type { GameRoomStub } from '../roomStubs'
import type { CallDeps, Caller } from './gameCalls'
import { gamesOf } from './games'

/** An act's value, or its refusal thrown for the answer. */
export async function act<N extends GameActName>(
  room: GameRoomStub,
  actor: string,
  name: N,
  args: GameActArgs<N>
): Promise<GameActResult<N>> {
  const answer: GameActAnswer<GameActResult<N>> = await room.act(actor, name, args)
  if (!answer.ok) throw new RoomRefusal(answer.refusal)
  return answer.value
}

/** Where a unit the player may see lives, and whether they may write it; null when nowhere. */
export async function findUnit(who: Caller, kind: EntityKind, id: string, deps: CallDeps) {
  const shelved = await deps.account(who.person).unit(who.person, id)
  if (shelved !== null && shelved.kind === kind) {
    return { home: { kind: 'account', userId: who.person } as HomeAddress, mayEdit: true }
  }
  for (const { gameId } of await gamesOf(deps.db, who.person)) {
    const room = deps.game(gameId)
    const unit = (await act(room, who.person, 'units', undefined as never)).find(
      u => u.id === id && u.kind === kind
    )
    if (unit === undefined) continue
    const runsTable = (await act(room, who.person, 'read', undefined as never))?.tableRunner
    const mayEdit = unit.ownerId === who.person || (kind === 'crawler' && runsTable === true)
    return { home: { kind: 'game', gameId } as HomeAddress, mayEdit }
  }
  return null
}

export const homeOf = (address: HomeAddress, deps: CallDeps): UnitHome =>
  address.kind === 'game'
    ? (deps.game(address.gameId) as unknown as UnitHome)
    : deps.account(address.userId)
