import { describe, expect, it } from 'bun:test'
import type { RoomDump } from 'kithtown/kith/worker/rooms'
import { backupKey, MOVE_RUN } from '../backups'
import type { OldRooms } from '../oldRooms'
import { runOldRooms } from '../oldRooms'
import { testDb } from './d1'

const ROSA = '111111111111111111'
const TAM = 'account:0b0d3f7e-3c5e-4a52-9d6e-0a1b2c3d4e5f'

const room = (...ids: string[]): RoomDump => ({
  format: 1,
  schema: 3,
  // Opening a room, even to look at it, names whose it is.
  tables: {
    account: [
      {
        id: 1,
        discord_id: 'whoever',
        display_name: null,
        avatar_url: null,
        created_at: 1,
        games_seeded: 1,
        discord_name: 'rosa'
      }
    ],
    units: ids.map(id => ({ id }))
  }
})

function world(run: string | null = 'clear', moved = 1) {
  const db = testDb()
  db.sqlite.exec(`
    insert into accounts (account_id, name, created_at, updated_at)
      values ('a-rosa', 'Rosa', 1, 1), ('a-tam', 'Tam', 1, 1);
    insert into person_ids (old_id, person_id) values ('${ROSA}', 'a-rosa'), ('${TAM}', 'a-tam')`)
  db.sqlite.query('update person_move set moved = ?, run = ?').run(moved, run)
  const held = new Map<string, RoomDump>([
    [ROSA, room('p-1', 'm-1')],
    [TAM, room('p-2')],
    ['a-rosa', room('p-1', 'm-1')],
    ['a-tam', room('p-2', 'p-3')]
  ])
  const kept = new Map(
    [ROSA, TAM].map(name => [backupKey(MOVE_RUN, 'account', name), JSON.stringify(held.get(name))])
  )
  const retired: string[] = []
  const rooms: OldRooms = {
    dump: async name => held.get(name) ?? room(),
    retire: async name => {
      retired.push(name)
      held.delete(name)
    }
  }
  const archive = {
    put: async () => undefined,
    get: async (key: string) => {
      const text = kept.get(key)
      return text === undefined ? null : { text: async () => text }
    }
  }
  const row = () =>
    db.sqlite.query('select run, report from person_move').get() as {
      run: string | null
      report: string | null
    }
  return { db, held, kept, retired, row, go: () => runOldRooms({ db, archive, rooms }) }
}

describe('clearing the rooms from before the move', () => {
  it('does nothing until asked, nor where the move has not run', async () => {
    for (const w of [world(null), world('clear', 0), world('2026-12-22T12-11-move')]) {
      expect(await w.go()).toBeNull()
      expect(w.retired).toEqual([])
    }
  })

  it('checks without emptying anything', async () => {
    const w = world('check')
    expect(await w.go()).toEqual({
      run: 'check',
      ok: true,
      counts: { people: 2, alreadyEmpty: 0, matched: 2, cleared: 0 },
      problems: []
    })
    expect(w.retired).toEqual([])
    expect(w.row().run).toBeNull()
  })

  it('empties the old rooms and no other, and goes on from what is left', async () => {
    const w = world()
    const report = await w.go()
    expect(report).toMatchObject({ ok: true, counts: { matched: 2, cleared: 2 } })
    expect(w.retired.toSorted()).toEqual([ROSA, TAM].toSorted())
    expect([...w.held.keys()]).toEqual(['a-rosa', 'a-tam'])
    expect(JSON.parse(w.row().report ?? '')).toEqual(report)
    // Asked once, it runs once; asked again, it finds them empty.
    expect(await w.go()).toBeNull()
    w.db.sqlite.exec("update person_move set run = 'clear'")
    expect(await w.go()).toMatchObject({ ok: true, counts: { alreadyEmpty: 2, cleared: 0 } })
  })

  it('keeps a room that differs in any way, and clears the rest', async () => {
    const breaks: [string, (w: ReturnType<typeof world>) => unknown][] = [
      ['differs from its backup', w => w.held.set(ROSA, room('p-1', 'm-1', 'late'))],
      ['has no backup', w => w.kept.delete(backupKey(MOVE_RUN, 'account', ROSA))],
      ['has nothing in the room now read', w => w.held.delete('a-rosa')],
      ['has what the room now read does not: unit m-1', w => w.held.set('a-rosa', room('p-1'))],
      ['has no account', w => w.db.sqlite.exec("delete from accounts where account_id = 'a-rosa'")]
    ]
    for (const [why, change] of breaks) {
      const w = world()
      change(w)
      const report = await w.go()
      expect(report?.ok).toBe(false)
      expect(report?.problems).toEqual([expect.stringContaining(`a-rosa: ${why}`)])
      expect(w.retired).toEqual([TAM])
    }
  })

  it('clears one whose units moved on only once somebody looked', async () => {
    const w = world('clear-reviewed')
    w.held.set('a-rosa', room('p-1'))
    expect(await w.go()).toMatchObject({ ok: true, counts: { cleared: 2 } })
  })

  it.each([
    ['patterns x-1', 'records', { tbl: 'patterns', app_id: 'x-1' }],
    ['seat p-1', 'seats', { pilot_id: 'p-1' }],
    ['Game g-1', 'games', { game_id: 'g-1' }],
    ['salvage area', 'salvage_area', { id: 1 }],
    ['their own name', 'account', { id: 1, display_name: 'Rosa', avatar_url: null }]
  ])('keeps one whose %s did not come over', async (name, table, row) => {
    const w = world()
    const more = room('p-1')
    const held: RoomDump = { ...more, tables: { ...more.tables, [table]: [row] } }
    w.held.set(ROSA, held)
    w.held.set('a-rosa', { ...more, tables: { units: more.tables.units ?? [] } })
    w.kept.set(backupKey(MOVE_RUN, 'account', ROSA), JSON.stringify(held))
    expect((await w.go())?.problems).toEqual([
      `a-rosa: has what the room now read does not: ${name}`
    ])
  })

  it('says it is unfinished until it is, not what the run before it found', async () => {
    const w = world()
    const during: (string | null)[] = []
    const seen = w.held.get.bind(w.held)
    w.held.get = name => {
      during.push(w.row().report)
      return seen(name)
    }
    const report = await w.go()
    expect(JSON.parse(during[0] ?? '')).toEqual({ run: 'clear', ok: false, unfinished: true })
    expect(JSON.parse(w.row().report ?? '')).toEqual(report)
  })

  it('never empties one, reviewed or not, whose player has nothing in the room now read', async () => {
    const w = world('clear-reviewed')
    w.held.delete('a-rosa')
    expect((await w.go())?.problems).toEqual(['a-rosa: has nothing in the room now read'])
    expect(w.retired).toEqual([TAM])
  })

  it('keeps one whose player’s own name is not in the room now read', async () => {
    const w = world()
    const named: RoomDump = { ...room(), tables: { account: [{ id: 1, display_name: 'Rosa' }] } }
    w.held.set(ROSA, named)
    w.held.set('a-rosa', room())
    w.kept.set(backupKey(MOVE_RUN, 'account', ROSA), JSON.stringify(named))
    expect((await w.go())?.problems).toEqual(['a-rosa: has nothing in the room now read'])
  })

  it('never empties a room somebody still goes by', async () => {
    const w = world()
    w.db.sqlite.exec(`update person_ids set old_id = 'a-rosa' where person_id = 'a-rosa'`)
    expect((await w.go())?.problems).toEqual(['a-rosa: goes by the same name as before'])
    expect(w.retired).toEqual([TAM])
  })
})
