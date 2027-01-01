/**
 * A table's state, as its room serves it (`rooms/protocol.ts`): the Stop
 * Sign, the primary crawler, the roster, the events and the crew's vitals;
 * and, from the account room, who may read each saved pattern. Each record is per reader (who showed the Stop Sign never leaves the
 * room) and only means anything live, so it is held in memory per room scope
 * rather than in the replica's tables: a reload starts from the room's next
 * snapshot, and offline a screen shows none of it.
 *
 * A room serves each in the shape its read of the same name answers, so
 * `useTable.ts` reads it here. Framework-free.
 */

import type { RecordTable } from '../rooms/protocol'
import { callEach, tell } from './oneChange'
import type { Scope } from './replica'

const STATE_TABLES = ['safety', 'game', 'members', 'events', 'crew', 'sharing'] as const
export type StateTable = (typeof STATE_TABLES)[number]

/** The tables a query answered with one row (or null); every other answered a list. */
const ONE_ROW: ReadonlySet<StateTable> = new Set(['safety', 'game', 'crew'])

type Body = Record<string, unknown>
type StateRecord = { appId: string; body: Body }

/** Each room scope's state tables, once its first snapshot came: each record by its app id. */
const held = new Map<Scope, Map<StateTable, Map<string, Body>>>()
const listeners = new Set<() => void>()
const answers = new Map<string, unknown>()

function changed(): void {
  answers.clear()
  tell(tellReaders)
}

const tellReaders = (): void => callEach(listeners)

export function isStateTable(table: RecordTable): table is StateTable {
  return (STATE_TABLES as readonly string[]).includes(table)
}

/** A snapshot: the scope's state tables, whole. */
export function serveTableState(
  scope: Scope,
  records: Partial<Record<RecordTable, readonly StateRecord[]>>
): void {
  const tables = new Map<StateTable, Map<string, Body>>()
  for (const table of STATE_TABLES) {
    tables.set(table, new Map((records[table] ?? []).map(r => [r.appId, r.body])))
  }
  held.set(scope, tables)
  changed()
}

/** One record, new or changed; before the scope's snapshot it waits for that. */
export function putTableState(scope: Scope, table: StateTable, record: StateRecord): void {
  const rows = held.get(scope)?.get(table)
  if (rows === undefined) return
  rows.set(record.appId, record.body)
  changed()
}

export function dropTableState(scope: Scope, table: StateTable, appId: string): void {
  if (held.get(scope)?.get(table)?.delete(appId) === true) changed()
}

/** A room's scope the player has left, or every scope at sign-out. */
export function forgetTableState(scope?: Scope): void {
  if (scope === undefined) held.clear()
  else held.delete(scope)
  changed()
}

/**
 * The table as its read answers: undefined before the scope's
 * snapshot, then the one record or null, or every record (sharing, each pattern's with its id as `appId`).
 * Stable between changes, for `useSyncExternalStore`.
 */
export function readTableState(scope: Scope, table: StateTable): unknown {
  const key = `${scope}\u0000${table}`
  if (answers.has(key)) return answers.get(key)
  const rows = held.get(scope)?.get(table)
  const answer =
    rows === undefined
      ? undefined
      : ONE_ROW.has(table)
        ? ([...rows.values()][0] ?? null)
        : [...rows].map(([id, body]) => (table === 'sharing' ? { ...body, appId: id } : body))
  answers.set(key, answer)
  return answer
}

export function subscribeTableState(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}
