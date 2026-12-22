/**
 * The nightly backup of every room (ADR-064 decision 4): each room's storage
 * as one JSON dump in the private R2 bucket `su-archive`, under
 * `rooms/<day>/<kind>/<name>.json`, with a manifest beside them. Durable
 * Objects keep 30 days of point-in-time recovery of their own; these outlast
 * it, and an admin's restore loads one into its room again
 * (`../accountRoutes.ts`, `docs/ops/room-backups.md`).
 *
 * Which rooms exist is the shared database's to say: an account room for
 * everybody who signed in or sits in a Game (by account id, or by the name they
 * had before the move to it, `./people.ts`), a Game room for every
 * Game it lists or that has a member. Walking them, a few at a time, is the
 * kit's (`archiveRooms`, shared with Duality Town's tables).
 */

import type { ArchiveManifest, RoomDump } from 'kithtown/kith/worker/rooms'
import { archiveKey, archiveRooms } from 'kithtown/kith/worker/rooms'
import type { SharedDb } from './db'
import { moveState } from './people'
import { renamed } from './personRename'

export type RoomKind = 'account' | 'game'

/** The slice of an R2 binding the backup uses. */
export type ArchiveBucket = {
  put(
    key: string,
    value: string,
    options: { httpMetadata: { contentType: string } }
  ): Promise<unknown>
  get(key: string): Promise<{ text(): Promise<string> } | null>
}

/** How the backup reaches a room (`../roomStubs.ts` `backupRooms`). */
export type BackupRooms = {
  dump(kind: RoomKind, name: string): Promise<RoomDump>
  restore(kind: RoomKind, name: string, dump: RoomDump): Promise<void>
}

/** What one night's run wrote, kept beside the dumps as `manifest.json`. */
export type BackupManifest = ArchiveManifest

const DAY = /^\d{4}-\d{2}-\d{2}$/

export const backupKey = (day: string, kind: RoomKind, name: string): string =>
  archiveKey(day, { kind, name })

/** Every room the shared database knows of, by kind. */
export async function roomNames(db: SharedDb): Promise<Record<RoomKind, string[]>> {
  const names = async (query: string) =>
    (await db.prepare(query).all<{ name: string }>()).results.map(row => row.name)
  const { moved } = await moveState(db)
  return {
    account: await names(
      moved
        ? `select account_id as name from accounts
           union select discord_id from memberships order by name`
        : `select discord_id as name from accounts where discord_id is not null
       union select 'account:' || substr(central_id, 6) from accounts
         where discord_id is null and central_id like 'kith:%'
       union select discord_id from memberships order by name`
    ),
    game: await names(
      'select game_id as name from games union select game_id from memberships order by name'
    )
  }
}

/**
 * Dump every room into the archive. A room that fails is listed in the
 * manifest and the others still run; the run then throws, so a failure
 * reaches Workers Issues, as does each room's own error.
 */
export async function backUpRooms(
  db: SharedDb,
  archive: ArchiveBucket,
  rooms: BackupRooms,
  now: number
): Promise<BackupManifest> {
  const names = await roomNames(db)
  return archiveRooms({
    archive,
    rooms: (['account', 'game'] as const).flatMap(kind =>
      names[kind].map(name => ({ kind, name }))
    ),
    dump: room => rooms.dump(room.kind as RoomKind, room.name),
    now
  })
}

/**
 * Load the dump `day` holds for one room back into it; `missing` when there is
 * none. Once people are named by account id, a dump from before is renamed as
 * the rooms were, and an account room goes by either name.
 */
export async function restoreRoom(
  db: SharedDb,
  archive: ArchiveBucket,
  rooms: BackupRooms,
  room: { day: string; kind: RoomKind; name: string }
): Promise<'restored' | 'missing'> {
  if (!DAY.test(room.day)) throw new Error(`not a backup day: ${room.day}`)
  const { moved } = await moveState(db)
  const { results } = moved
    ? await db
        .prepare('select old_id, person_id from person_ids')
        .all<{ old_id: string; person_id: string }>()
    : { results: [] }
  const ids = new Map(results.map(r => [r.old_id, r.person_id]))
  const name = (room.kind === 'account' ? ids.get(room.name) : undefined) ?? room.name
  const before = results.filter(r => room.kind === 'account' && r.person_id === name)
  for (const filed of [name, ...before.map(r => r.old_id)]) {
    const object = await archive.get(backupKey(room.day, room.kind, filed))
    if (object === null) continue
    const dump = JSON.parse(await object.text()) as RoomDump
    await rooms.restore(room.kind, name, renamed(dump, ids).dump)
    return 'restored'
  }
  return 'missing'
}
