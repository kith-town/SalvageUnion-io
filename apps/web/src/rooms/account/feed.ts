import { roomLinks, roomUnit } from '../game/feed'
import { fromJson } from '../game/store'
import type { ServerMessage } from '../protocol'
import type { AccountRoomLogic } from './accountRoomLogic'
import { SHELF_RECORDS } from './shelf'

/**
 * What an account room tells its player's sockets (`../protocol.ts`): the
 * whole Shelf (with each pattern's sharing as a `sharing` record) on connect
 * and after a unit or record changes, else one `applied` per op (`appliedMessages`, shared with the Game
 * room). Anyone
 * but the room's player is told nothing.
 */
export function shelfSnapshot(room: AccountRoomLogic, actor: string): ServerMessage {
  const { shelf } = room
  if (shelf.owner() !== actor) return { type: 'snapshot', units: [], records: {}, links: [] }
  const records = Object.fromEntries(
    SHELF_RECORDS.map(table => [
      table,
      shelf.store
        .rows('select app_id, body, updated_at from records where tbl = ? order by app_id', table)
        .map(row => ({
          appId: String(row.app_id),
          body: fromJson<Record<string, unknown>>(row.body),
          updatedAt: Number(row.updated_at)
        }))
    ])
  )
  return {
    type: 'snapshot',
    units: shelf.list(actor).map(unit => roomUnit(unit, null)),
    records: {
      ...records,
      sharing: room.sharing.patternSharing(actor).map(({ appId, sharing }) => ({
        appId,
        body: { ...sharing },
        updatedAt: 0
      }))
    },
    links: roomLinks(shelf.store)
  }
}
