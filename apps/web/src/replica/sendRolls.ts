/**
 * A Game's own Change Log rows (Play's rolls), each sent to its Game's room,
 * and never written twice when an answer was lost on the way.
 */

import { captureException } from '../lib/observability'
import type { RollRow } from '../rooms/game/log'
import { gameScope } from './replica'
import type { Room } from './roomSocket'
import { RoomDeclined, roomReady } from './roomSocket'
import { WritesBlockedOffline, writable } from './sync'
import { readTableState } from './tableState'

/**
 * A list of rolls this long may be missing older ones: a room shows its newest
 * 100 (`rooms/game/log.ts`), less the private ones that are not this player's.
 */
export const LONG_LIST = 50

/** Rows sent and never answered: each may have landed, and a room would write it twice. */
const doubted = new Set<string>()
/** Told apart by its words too: one press can make two rolls in the same millisecond. */
const rowKey = (gameId: string, row: { ts: number; source: string }, words: unknown): string =>
  `${gameId} ${row.ts} ${row.source} ${typeof words === 'string' ? words : 'A roll'}`
const sentKey = (gameId: string, row: { ts: number; source: string; after: unknown }): string =>
  rowKey(gameId, row, (row.after as { description?: unknown } | null)?.description)

/** `rows` without those an unanswered send turns out to have landed, as the room's rolls say. */
async function notLanded<R extends { ts: number; source: string; after: unknown }>(
  room: Room,
  gameId: string,
  rows: readonly R[]
): Promise<readonly R[]> {
  if (!rows.some(e => doubted.has(sentKey(gameId, e)))) return rows
  // A room answers in order: once this read is answered, its snapshot is in.
  await room.act('changeLog.forEntity', { entityId: gameId }).catch((err: unknown) => {
    if (!(err instanceof RoomDeclined)) throw err
  })
  const held = readTableState(gameScope(gameId), 'rolls') as readonly RollRow[] | null | undefined
  // The room shows its newest rolls only: past a long list's oldest, nobody can
  // say, and a second copy is worse than a line the Feed no longer shows.
  const oldest =
    held == null || held.length < LONG_LIST ? 0 : Math.min(...held.map(roll => roll.ts))
  const landed = new Set(held?.map(roll => rowKey(gameId, roll, roll.description)))
  const missing = rows.filter(e => {
    const key = sentKey(gameId, e)
    return !(doubted.has(key) && (landed.has(key) || e.ts < oldest))
  })
  for (const key of landed) doubted.delete(key)
  return missing
}

/**
 * Send a batch of Change Log rows. A unit's history is its ops (`rooms/ops.ts`'s
 * `entityLog`), so only a Game's own rows (its rolls) are written, each to its
 * Game's room.
 *
 * Never throws: the log is provenance ABOUT a write that has already
 * happened, and failing the user's edit because its row did not land would
 * trade a real write for a record of one. A failure is reported here, once,
 * under one fingerprint, not by each caller. Each Game's room is waited for
 * while its socket is still opening (`roomReady`), as every other write is;
 * answers whether every row landed, so a roll held offline stays held until
 * it has (r7 B3).
 */
export async function sendChangeLog(
  entries: readonly {
    gameId: string | null
    entityType: 'pilot' | 'mech' | 'crawler' | 'npc' | 'softLink' | 'game'
    entityId: string
    ts: number
    kind: 'transaction' | 'override' | 'manual'
    field: string
    before: unknown
    after: unknown
    source: string
  }[]
): Promise<boolean> {
  if (!writable()) return false
  if (entries.length === 0) return true

  const byGame = new Map<string, typeof entries>()
  for (const e of entries) {
    if (e.gameId === null || e.entityType !== 'game') continue
    byGame.set(e.gameId, [...(byGame.get(e.gameId) ?? []), e])
  }
  try {
    for (const [gameId, all] of byGame) {
      const room = await roomReady(gameId)
      if (room === null) return false
      const rows = await notLanded(room, gameId, all)
      if (rows.length === 0) continue
      await room
        .act('changeLog.appendChangeLog', {
          entries: rows.map(({ entityType, field, after, source, ts }) => ({
            entityType,
            field,
            after,
            source,
            ts
          }))
        })
        .catch((err: unknown) => {
          // Refused or never sent, it did not land; only one left unanswered may have.
          if (err instanceof WritesBlockedOffline && err.reason === 'unanswered')
            for (const e of rows) doubted.add(sentKey(gameId, e))
          throw err
        })
      for (const e of rows) doubted.delete(sentKey(gameId, e))
    }
    return true
  } catch (err) {
    // A connection gone again is not a fault: the row waits with its roll.
    if (!(err instanceof WritesBlockedOffline)) {
      captureException(err, undefined, { fingerprint: ['rooms', 'changeLog:appendChangeLog'] })
    }
    return false
  }
}
