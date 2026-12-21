import type { ApplyOp } from '../ops'
import type { RoomSql } from '../sql'
import { AccountGames } from './games'
import { AccountSharing } from './sharing'
import { AccountShelf } from './shelf'
import { AccountSoloArea } from './soloArea'
import { AccountSoloPlay } from './soloPlay'
import { AccountTransit } from './transit'

/**
 * One player's room, as plain logic over its SQL: what the `AccountRoom`
 * Durable Object serves (`../../worker/rooms.ts`). The Shelf is the
 * player's units and what they write; transit is what crosses into a Game
 * and back; the solo area is what their own table
 * is salvaging, and solo its seats and Downtime; sharing is the Shelf's
 * records and who may read them; games, the Games the player is in.
 */
export class AccountRoomLogic {
  readonly shelf: AccountShelf
  readonly transit: AccountTransit
  readonly soloArea: AccountSoloArea
  readonly solo: AccountSoloPlay
  readonly sharing: AccountSharing
  readonly games: AccountGames

  constructor(sql: RoomSql, deps: { applyOp: ApplyOp; newId?: () => string }) {
    this.shelf = new AccountShelf(sql, {
      applyOp: deps.applyOp,
      newId: deps.newId ?? (() => crypto.randomUUID())
    })
    this.soloArea = new AccountSoloArea(this.shelf)
    this.solo = new AccountSoloPlay(this.shelf)
    this.transit = new AccountTransit(this.shelf)
    this.sharing = new AccountSharing(this.shelf)
    this.games = new AccountGames(sql)
  }
}
