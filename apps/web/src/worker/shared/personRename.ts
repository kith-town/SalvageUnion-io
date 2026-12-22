/** Renaming people in a room's whole storage (`./personMove.ts`): plain JSON in, plain JSON out. */

import type { RoomDump } from 'kithtown/kith/worker/rooms'

/** A name a person has here before the move: a Discord id, or a stand-in for one. */
const SHAPE = 'account:[0-9a-f-]{36}|test:[0-9a-f]{64}|\\d{15,20}'

export const NAME = new RegExp(`^(?:${SHAPE})$`)

/**
 * A name standing whole: a cell of its own, a JSON string (escaped or not) or a
 * part between colons. One inside a sentence or an avatar's address is text.
 */
const WHOLE = new RegExp(`(?<=^|[":])(?:${SHAPE})(?=$|["\\\\:])`, 'g')

type Cell = RoomDump['tables'][string][number][string]

function cellsOf(
  dump: RoomDump,
  change: (cell: Cell, table: string, column: string) => Cell
): RoomDump['tables'] {
  return Object.fromEntries(
    Object.entries(dump.tables).map(([table, rows]) => [
      table,
      rows.map(row =>
        Object.fromEntries(
          Object.entries(row).map(([column, cell]) => [column, change(cell, table, column)])
        )
      )
    ])
  )
}

/** `dump` with every whole name `ids` holds replaced, and the cells changed, each as `table.column`. */
export function renamed(
  dump: RoomDump,
  ids: ReadonlyMap<string, string>
): { dump: RoomDump; places: string[] } {
  const places: string[] = []
  const tables = cellsOf(dump, (cell, table, column) => {
    if (typeof cell !== 'string') return cell
    const after = cell.replace(WHOLE, name => ids.get(name) ?? name)
    if (after !== cell) places.push(`${table}.${column}`)
    return after
  })
  return { dump: { ...dump, tables }, places }
}

/** An avatar's address and a mention name a Discord user, whoever they are here. */
const DISCORD_TEXT = /(?:avatars|users)\/\d+|<@!?\d+>/g
/** A name with a space beside it is somebody's own words, as in "my id is …". */
const ANY = new RegExp(`(?<!\\s)(?:${SHAPE})(?!\\s)`, 'g')

/** Where `dump` still names somebody by a name `ids` replaces, as `table.column`. */
export function leftBehind(dump: RoomDump, ids: ReadonlyMap<string, string>): string[] {
  const left = new Set<string>()
  cellsOf(dump, (cell, table, column) => {
    if (typeof cell === 'string')
      for (const [name] of cell.replace(DISCORD_TEXT, '').matchAll(ANY))
        if (ids.has(name)) left.add(`${table}.${column}`)
    return cell
  })
  return [...left]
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
