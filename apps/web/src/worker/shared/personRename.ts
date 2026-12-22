/**
 * Renaming people in a room's whole storage, for a backup from before they were
 * named by account id (`./backups.ts`): plain JSON in, plain JSON out.
 */

import type { RoomDump } from 'kithtown/kith/worker/rooms'

/** A name a person had here before the move: a Discord id, or a stand-in for one. */
const SHAPE = 'account:[0-9a-f-]{36}|test:[0-9a-f]{64}|\\d{15,20}'

/**
 * A name standing whole: a cell of its own, a JSON string (escaped or not) or a
 * part between colons. One inside a sentence or an avatar's address is text.
 */
const WHOLE = new RegExp(`(?<=^|[":])(?:${SHAPE})(?=$|["\\\\:])`, 'g')

/** `dump` with every whole name `ids` holds replaced. */
export function renamed(dump: RoomDump, ids: ReadonlyMap<string, string>): RoomDump {
  const tables = Object.fromEntries(
    Object.entries(dump.tables).map(([table, rows]) => [
      table,
      rows.map(row =>
        Object.fromEntries(
          Object.entries(row).map(([column, cell]) => [
            column,
            typeof cell === 'string' ? cell.replace(WHOLE, name => ids.get(name) ?? name) : cell
          ])
        )
      )
    ])
  )
  return { ...dump, tables }
}

/** Whether two dumps hold the same rows, in any order. */
export function sameRoom(a: RoomDump, b: RoomDump): boolean {
  const plain = (dump: RoomDump) =>
    JSON.stringify([
      dump.schema,
      Object.entries(dump.sequences ?? {}).sort(),
      Object.entries(dump.tables)
        .map(([table, rows]) => [
          table,
          rows.map(row => JSON.stringify(Object.entries(row).sort())).sort()
        ])
        .sort()
    ])
  return plain(a) === plain(b)
}
