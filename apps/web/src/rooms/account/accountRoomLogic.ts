import type { ApplyOp } from '../ops'
import type { RoomSql } from '../sql'
import { AccountGames } from './games'
import { AccountSharing } from './sharing'
import { AccountShelf } from './shelf'
import { AccountTransit } from './transit'

/**
 * One player's room, as plain logic over its SQL: what the `AccountRoom`
 * Durable Object serves (`../../worker/rooms.ts`). The Shelf is the
 * player's units and what they write; transit is what crosses into a Game
 * and back; sharing is the Shelf's
 * records and who may read them; games, the Games the player is in.
 */
export class AccountRoomLogic {
  readonly shelf: AccountShelf
  readonly transit: AccountTransit
  readonly sharing: AccountSharing
  readonly games: AccountGames

  constructor(sql: RoomSql, deps: { applyOp: ApplyOp; newId?: () => string }) {
    this.shelf = new AccountShelf(sql, {
      applyOp: deps.applyOp,
      newId: deps.newId ?? (() => crypto.randomUUID())
    })
    this.transit = new AccountTransit(this.shelf)
    this.sharing = new AccountSharing(this.shelf)
    this.games = new AccountGames(sql)
  }
}
