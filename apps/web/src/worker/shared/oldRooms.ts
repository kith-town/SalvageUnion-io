/**
 * Clearing the account rooms people had before the move to their account ids
 * (docs/architecture/rooms.md, "Who a person is"), which nobody reads. Run by the
 * Worker's every-minute cron when `person_move.run` says so, and otherwise nothing:
 *
 *   - `check`: compare every old room with the backup the move took of it, the
 *     backup the room their account id names was written from. Changes nothing.
 *   - `clear`: the same, and each old room that passes is emptied.
 *   - `clear-reviewed`: `clear`, and the rooms kept only for something (`keptIn`)
 *     no longer in the room now read. For once each of those was found to have
 *     moved to a Campaign, or been removed by its player, since the move.
 *
 * An old room that differs in any way from its backup, or holds something the
 * room now read does not, is kept and named in `person_move.report`.
 * Asked again, it goes on from what is left. An emptied room's rows stay in the
 * move's backup for as long as the archive keeps it. Restoring that backup writes
 * them over the room now read, not the old one (docs/ops/room-backups.md).
 */

import type { RoomDump } from 'kithtown/kith/worker/rooms'
import type { ArchiveBucket } from './backups'
import { backupKey, MOVE_RUN } from './backups'
import type { SharedDb } from './db'
import { sameRoom } from './personRename'

/** An account room as this reaches it (`../roomStubs.ts` `accountRooms`). */
export type OldRooms = {
  dump(name: string): Promise<RoomDump>
  retire(name: string): Promise<void>
}

type Ask = 'check' | 'clear' | 'clear-reviewed'

export type OldRoomsReport = {
  run: Ask
  ok: boolean
  counts: { people: number; alreadyEmpty: number; matched: number; cleared: number }
  problems: string[]
}

type Person = { oldId: string; personId: string; account: string | null }

/** How many rooms are looked at together. */
const AT_ONCE = 8

/**
 * Whether a room holds nothing its player put there. Opening one, even to look
 * at it, writes its `account` row (`shelf.claim`), and signing in fills in more:
 * only the name and avatar in it are the player's own.
 */
function isBlank(dump: RoomDump): boolean {
  return Object.entries(dump.tables).every(([table, rows]) =>
    table === 'account'
      ? rows.every(row => row.display_name == null && row.avatar_url == null)
      : rows.length === 0
  )
}

/**
 * What a player keeps in their room, each by name. Left out: the ops, a
 * history the room trims itself, and the leases and imports, its own notes.
 */
const keptIn = (dump: RoomDump): string[] => [
  ...(dump.tables.units ?? []).map(unit => `unit ${unit.id}`),
  ...(dump.tables.records ?? []).map(record => `${record.tbl} ${record.app_id}`),
  ...(dump.tables.links ?? []).map(l => `link ${l.type} ${l.from_id} ${l.to_id} ${l.slot_key}`),
  ...(dump.tables.seats ?? []).map(seat => `seat ${seat.pilot_id}`),
  ...(dump.tables.games ?? []).map(game => `Game ${game.game_id}`),
  ...(dump.tables.salvage_area ?? []).map(() => 'salvage area'),
  ...(dump.tables.account ?? []).flatMap(account => [
    ...(account.display_name == null ? [] : ['their own name']),
    ...(account.avatar_url == null ? [] : ['their own avatar'])
  ])
]

/** Why an old room must stay, or null when all it holds was carried over. */
async function reasonToKeep(
  person: Person,
  old: RoomDump,
  now: RoomDump,
  archive: ArchiveBucket,
  run: Ask
): Promise<string | null> {
  if (person.account === null) return 'has no account'
  const kept = await archive.get(backupKey(MOVE_RUN, 'account', person.oldId))
  if (kept === null) return 'has no backup from the move'
  if (!sameRoom(old, JSON.parse(await kept.text()) as RoomDump))
    return 'differs from its backup from the move'
  if (isBlank(now)) return 'has nothing in the room now read'
  if (run === 'clear-reviewed') return null
  const there = new Set(keptIn(now))
  const gone = keptIn(old).filter(name => !there.has(name))
  return gone.length > 0 ? `has what the room now read does not: ${gone.join(', ')}` : null
}

/** Run what `person_move.run` asks for; null when it asks for nothing. */
export async function runOldRooms(deps: {
  db: SharedDb
  archive: ArchiveBucket
  rooms: OldRooms
}): Promise<OldRoomsReport | null> {
  const { db, archive, rooms } = deps
  const row = await db
    .prepare(
      `select run from person_move
       where id = 1 and moved = 1 and run in ('check', 'clear', 'clear-reviewed')`
    )
    .first<{ run: Ask }>()
  if (row === null) return null
  const claimed = await db
    .prepare(
      'update person_move set run = null, report = ?2 where id = 1 and run = ?1 returning id'
    )
    // What stands if this run never finishes.
    .bind(row.run, JSON.stringify({ run: row.run, ok: false, unfinished: true }))
    .first<{ id: number }>()
  if (claimed === null) return null

  const { results } = await db
    .prepare(
      `select p.old_id as oldId, p.person_id as personId, a.account_id as account
       from person_ids p left join accounts a on a.account_id = p.person_id order by p.old_id`
    )
    .all<Person>()
  const counts = { people: results.length, alreadyEmpty: 0, matched: 0, cleared: 0 }
  const problems: string[] = []

  const one = async (person: Person): Promise<void> => {
    // The room everybody reads is never the one to empty.
    if (person.oldId === person.personId) throw new Error('goes by the same name as before')
    const old = await rooms.dump(person.oldId)
    if (isBlank(old)) {
      counts.alreadyEmpty++
      return
    }
    const now = await rooms.dump(person.personId)
    const reason = await reasonToKeep(person, old, now, archive, row.run)
    if (reason !== null) throw new Error(reason)
    counts.matched++
    if (row.run === 'check') return
    await rooms.retire(person.oldId)
    if (!isBlank(await rooms.dump(person.oldId))) throw new Error('did not empty')
    counts.cleared++
  }

  for (let at = 0; at < results.length; at += AT_ONCE) {
    const batch = results.slice(at, at + AT_ONCE)
    const done = await Promise.allSettled(batch.map(one))
    done.forEach((result, i) => {
      // Named by account id: the report is no place for a Discord id.
      if (result.status === 'rejected')
        problems.push(`${batch[i]?.personId}: ${(result.reason as Error).message}`)
    })
  }

  const report = { run: row.run, ok: problems.length === 0, counts, problems }
  await db
    .prepare('update person_move set report = ?1 where id = 1')
    .bind(JSON.stringify(report))
    .run()
  return report
}
