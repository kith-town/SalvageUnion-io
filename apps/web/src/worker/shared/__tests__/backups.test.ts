import { describe, expect, it } from 'bun:test'
import type { RoomDump } from 'kithtown/kith/worker/rooms'
import type { ArchiveBucket, BackupRooms, RoomKind } from '../backups'
import { backUpRooms, backupKey, MOVE_RUN, restoreRoom, roomNames } from '../backups'
import { testDb } from './d1'

/** The nightly room backup (ADR-064 decision 4) and an admin's restore. */

const NOW = Date.UTC(2026, 9, 30, 4, 43)
const FULL: RoomDump = { format: 1, schema: 3, tables: { units: [{ id: 'u-1' }] } }
const EMPTY: RoomDump = { format: 1, schema: 3, tables: { units: [] } }

function archive(): ArchiveBucket & { objects: Map<string, string> } {
  const objects = new Map<string, string>()
  return {
    objects,
    put: async (key, value) => {
      objects.set(key, value)
    },
    get: async key => {
      const value = objects.get(key)
      return value === undefined ? null : { text: async () => value }
    }
  }
}

function seeded() {
  const db = testDb()
  db.sqlite.exec(`
    insert into accounts (account_id, discord_id, created_at, updated_at) values ('a-1', 'd-1', 1, 1);
    insert into accounts (account_id, test_email, created_at, updated_at) values ('a-2', 't@x', 1, 1);
    insert into games (game_id, name, updated_at) values ('g-1', 'Wastes', 1);
    insert into memberships (game_id, discord_id, mediator, organizer) values ('g-2', 'a-2', 0, 1), ('g-2', 'a-gone', 0, 0);
  `)
  return db
}

describe('which rooms are backed up', () => {
  it('are every account and every member’s, and every listed or joined Campaign', async () => {
    expect(await roomNames(seeded())).toEqual({
      account: ['a-1', 'a-2', 'a-gone'],
      game: ['g-1', 'g-2']
    })
  })
})

describe('the nightly backup', () => {
  it('writes one dump per room that keeps rows, and a manifest', async () => {
    const bucket = archive()
    const rooms: BackupRooms = {
      dump: async (kind, name) => (name === 'a-1' || kind === 'game' ? FULL : EMPTY),
      restore: async () => {}
    }
    const manifest = await backUpRooms(seeded(), bucket, rooms, NOW)
    expect(manifest).toEqual({
      takenAt: '2026-10-30T04:43:00.000Z',
      written: 3,
      empty: 2,
      failed: []
    })
    expect([...bucket.objects.keys()].sort()).toEqual([
      'rooms/2026-10-30/account/a-1.json',
      'rooms/2026-10-30/game/g-1.json',
      'rooms/2026-10-30/game/g-2.json',
      'rooms/2026-10-30/manifest.json'
    ])
    expect(JSON.parse(bucket.objects.get('rooms/2026-10-30/game/g-1.json') ?? '')).toEqual(FULL)
  })

  it('backs up the other rooms when one fails, then throws naming it', async () => {
    const bucket = archive()
    const rooms: BackupRooms = {
      dump: async (kind, name) => {
        if (kind === 'game' && name === 'g-1') throw new Error('room down')
        return FULL
      },
      restore: async () => {}
    }
    await expect(backUpRooms(seeded(), bucket, rooms, NOW)).rejects.toThrow('game/g-1')
    const manifest = JSON.parse(bucket.objects.get('rooms/2026-10-30/manifest.json') ?? '')
    expect(manifest.written).toBe(4)
    expect(manifest.failed).toEqual([{ kind: 'game', name: 'g-1' }])
  })

  it('files a name a path cannot carry under its encoding', () => {
    expect(backupKey('2026-10-30', 'game', 'a/b')).toBe('rooms/2026-10-30/game/a%2Fb.json')
  })
})

describe('restoring a room', () => {
  it('loads the dump that day holds into its room', async () => {
    const db = seeded()
    const bucket = archive()
    await bucket.put(backupKey('2026-10-29', 'account', 'a-1'), JSON.stringify(FULL), {
      httpMetadata: { contentType: 'application/json' }
    })
    const loaded: [RoomKind, string, RoomDump][] = []
    const rooms: BackupRooms = {
      dump: async () => EMPTY,
      restore: async (kind, name, dump) => {
        loaded.push([kind, name, dump])
      }
    }
    expect(
      await restoreRoom(db, bucket, rooms, { day: '2026-10-29', kind: 'account', name: 'a-1' })
    ).toBe('restored')
    expect(loaded).toEqual([['account', 'a-1', FULL]])
    expect(
      await restoreRoom(db, bucket, rooms, { day: '2026-10-28', kind: 'account', name: 'a-1' })
    ).toBe('missing')
    await expect(
      restoreRoom(db, bucket, rooms, { day: '../x', kind: 'account', name: 'a-1' })
    ).rejects.toThrow('not a backup day')
  })

  it('names people by account id in a dump from before the move, by either name', async () => {
    const db = seeded()
    const [ROSA, SOL] = ['111111111111111111', '333333333333333333']
    db.sqlite.exec(`insert into person_ids (old_id, person_id) values ('${ROSA}', 'a-1')`)
    const bucket = archive()
    const day = '2026-10-29'
    const file = (kind: RoomKind, name: string, owners: string[]) =>
      bucket.put(
        backupKey(day, kind, name),
        JSON.stringify({ ...FULL, tables: { units: owners.map(owner_id => ({ owner_id })) } }),
        { httpMetadata: { contentType: 'application/json' } }
      )
    await file('account', ROSA, [ROSA])
    await file('game', 'g-1', [ROSA, SOL])
    const loaded: [RoomKind, string, unknown][] = []
    const rooms: BackupRooms = {
      dump: async () => EMPTY,
      restore: async (kind, name, dump) => {
        loaded.push([kind, name, dump.tables.units])
      }
    }
    await bucket.put(backupKey(MOVE_RUN, 'account', ROSA), JSON.stringify(FULL), {
      httpMetadata: { contentType: 'application/json' }
    })
    for (const name of [ROSA, 'a-1'])
      expect(await restoreRoom(db, bucket, rooms, { day, kind: 'account', name })).toBe('restored')
    await restoreRoom(db, bucket, rooms, { day, kind: 'game', name: 'g-1' })
    // As it stood just before the move, too.
    const before = { day: MOVE_RUN, kind: 'account', name: 'a-1' } as const
    expect(await restoreRoom(db, bucket, rooms, before)).toBe('restored')
    loaded.pop()
    expect(loaded).toEqual([
      ['account', 'a-1', [{ owner_id: 'a-1' }]],
      ['account', 'a-1', [{ owner_id: 'a-1' }]],
      ['game', 'g-1', [{ owner_id: 'a-1' }, { owner_id: SOL }]]
    ])
  })
})
