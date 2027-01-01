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

/** Where a unit the player may see lives, whether it is theirs to write (`mayEdit`), and
 * whether they may edit it as the Mediator of its player (`gmEdit`); null when nowhere. */
export async function findUnit(who: Caller, kind: EntityKind, id: string, deps: CallDeps) {
  // Both at once, and then every Game: each is a trip, far from the rooms and the database.
  const [shelved, games] = await Promise.all([
    deps.account(who.person).unit(who.person, id),
    gamesOf(deps.db, who.person)
  ])
  if (shelved !== null && shelved.kind === kind) {
    return {
      home: { kind: 'account', userId: who.person } as HomeAddress,
      mayEdit: true,
      gmEdit: false
    }
  }
  const looks = games.map(async ({ gameId }) => {
    const room = deps.game(gameId)
    const unit = (await act(room, who.person, 'units', undefined as never)).find(
      u => u.id === id && u.kind === kind
    )
    if (unit === undefined) return null
    const mine = unit.ownerId === who.person
    const runs =
      !mine &&
      (kind === 'crawler' || (kind !== 'npc' && unit.ownerId !== null)) &&
      (await act(room, who.person, 'read', undefined as never))?.tableRunner === true
    return {
      home: { kind: 'game', gameId } as HomeAddress,
      mayEdit: mine || (kind === 'crawler' && runs),
      gmEdit: kind !== 'crawler' && runs
    }
  })
  // Found in one, a room that failed further down the list is nobody's trouble.
  for (const look of looks) look.catch(() => undefined)
  for (const look of looks) {
    const found = await look
    if (found !== null) return found
  }
  return null
}

export const homeOf = (address: HomeAddress, deps: CallDeps): UnitHome =>
  address.kind === 'game'
    ? (deps.game(address.gameId) as unknown as UnitHome)
    : deps.account(address.userId)
