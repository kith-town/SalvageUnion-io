import { beforeEach, describe, expect, it } from 'bun:test'
import type { RoomDump } from 'kithtown/kith/worker/rooms'
import { d1Sql } from 'kithtown/worker/d1'
import type { ArchiveBucket, RoomKind } from '../backups'
import type { MoveDeps, MoveReport, MoveRooms } from '../personMove'
import { PERSON_COLUMNS, runPersonMove } from '../personMove'
import { testDb } from './d1'

/** Moving everybody to their account's id, over rooms kept as plain dumps. */

const ROSA = '111111111111111111'
const SOL = '333333333333333333'
const TAM = 'account:0b0d3f7e-3c5e-4a52-9d6e-0a1b2c3d4e5f'
const NOW = Date.UTC(2026, 11, 22, 13)

let db: ReturnType<typeof testDb>
let kept: Map<string, RoomDump>
let archived: Map<string, string>
let did: string[]
let clock: number
/** Rooms of these names fail to load. */
let broken: Set<string>
let offersOut: number
/** What holding a room does besides. */
let onHold: (name: string) => void
let noted: Record<string, string[]>

const row = (sql: string) => db.sqlite.query(sql).all() as Record<string, unknown>[]
const at = (kind: RoomKind, name: string) => `${kind}/${name}`
const EMPTY: RoomDump = { format: 1, schema: 3, tables: {} }

const rooms: MoveRooms = {
  hold: async (kind, name) => {
    did.push(`hold ${at(kind, name)}`)
    onHold(name)
    return offersOut
  },
  dump: async (kind, name) => structuredClone(kept.get(at(kind, name)) ?? EMPTY),
  load: async (kind, name, dump) => {
    if (broken.has(name)) throw new Error(`${name} is down`)
    did.push(`load ${at(kind, name)}`)
    kept.set(at(kind, name), structuredClone(dump))
  },
  retire: async (kind, name) => {
    did.push(`retire ${at(kind, name)}`)
    kept.delete(at(kind, name))
  },
  gameIds: async name => noted[name] ?? []
}

const archive: ArchiveBucket = {
  put: async (key, value) => {
    archived.set(key, value)
  },
  get: async key => {
    const text = archived.get(key)
    return text === undefined ? null : { text: async () => text }
  }
}

const deps = (over: Partial<MoveDeps> = {}): MoveDeps => ({
  db,
  sql: d1Sql(db as never),
  archive,
  rooms,
  now: () => clock,
  wait: async () => undefined,
  ...over
})

async function asked(ask: string, over: Partial<MoveDeps> = {}): Promise<MoveReport | null> {
  db.sqlite.query('update person_move set ask = ?').run(ask)
  return runPersonMove(deps(over))
}

const state = () =>
  row('select moved, paused, ask, run, beat_at, changing from person_move')[0] as Record<
    string,
    unknown
  >
const RESTING = { moved: 0, paused: 0, ask: null, run: null, beat_at: null, changing: 0 }

const shelf = (owner: string): RoomDump => ({
  format: 1,
  schema: 3,
  tables: { account: [{ discord_id: owner }], units: [{ id: 'p-1', owner_id: owner }] }
})
const GAME: RoomDump = {
  format: 1,
  schema: 5,
  tables: {
    members: [{ user_id: ROSA }, { user_id: TAM }, { user_id: SOL }],
    ops: [{ id: 'o-1', author: '999999999999999999' }]
  }
}

beforeEach(() => {
  db = testDb()
  did = []
  clock = NOW
  broken = new Set()
  offersOut = 0
  onHold = () => {}
  noted = {}
  archived = new Map()
  db.sqlite.exec(`
    insert into accounts (account_id, discord_id, central_id, created_at, updated_at) values
      ('a-rosa', '${ROSA}', null, 1, 1), ('a-tam', null, 'kith:${TAM.slice(8)}', 1, 1);
    insert into games (game_id, name, updated_at) values ('g-1', 'Wastes', 1);
    insert into memberships (game_id, discord_id, mediator, organizer) values
      ('g-1', '${ROSA}', 1, 0), ('g-1', '${TAM}', 0, 0), ('g-1', '${SOL}', 0, 0);
    insert into account_totals (discord_id, updated_at) values ('${ROSA}', 1), ('${SOL}', 1);
    insert into public_sheets (kind, app_id, owner_id, page, preview, created_at, updated_at, room) values
      ('pilot', 'p-1', '${ROSA}', '{}', '{}', 1, 1, 'game:g-1'),
      ('pilot', 'p-2', '${TAM}', '{}', '{}', 1, 1, 'account:${TAM}'),
      ('crawler', 'c-1', null, '{}', '{}', 1, 1, 'game:g-1');
    insert into feedback (sender, source, kind, created_at) values ('discord:${ROSA}', 'site', 'bug', 1);
  `)
  kept = new Map([
    [`account/${ROSA}`, shelf(ROSA)],
    [`account/${TAM}`, shelf(TAM)],
    [`account/${SOL}`, shelf(SOL)],
    ['game/g-1', GAME]
  ])
})

describe('the columns that name a person', () => {
  it('are every one the shared database has', () => {
    const named = row(
      `select m.name as t, c.name as c from sqlite_master m, pragma_table_info(m.name) c
       where m.type = 'table' and (c.name like '%discord_id' or c.name like '%owner_id'
         or c.name like '%reporter%' or c.name like '%\\_by' escape '\\' or c.name like '%user_id' or c.name like '%person%')`
    )
      .map(({ t, c }) => `${t}.${c}`)
      // Sign-in's own, the move's own, and the names people show (`mediated_by`, `made_by`).
      // A removal is kept by the name Kith.town knows them by (`kithSeats.ts`).
      .filter(
        name => !/^(accounts|person_\w+|kith_seat_removals)\.|\.(mediated_by|made_by)$/.test(name)
      )
    expect(named.sort()).toEqual(PERSON_COLUMNS.map(c => c.join('.')).sort())
  })
})

describe('moving people to their account ids', () => {
  it('does nothing until asked', async () => {
    expect(await runPersonMove(deps())).toBeNull()
    expect(did).toEqual([])
    expect(state()).toEqual(RESTING)
  })

  it('names everybody by account id in every room and row, and turns the site over', async () => {
    const before = new Map(kept)
    const report = await asked('move')
    expect(report).toMatchObject({ ok: true, problems: [], counts: { people: 3, accountsMade: 1 } })
    expect(state()).toEqual({ ...RESTING, moved: 1 })
    const sol = String(
      row(`select account_id from accounts where discord_id = '${SOL}'`)[0]?.account_id
    )
    expect(row('select old_id, person_id from person_ids').length).toBe(3)
    expect(
      row('select discord_id from memberships')
        .map(r => r.discord_id)
        .sort()
    ).toEqual(['a-rosa', 'a-tam', sol].sort())
    expect(row('select app_id, owner_id, room from public_sheets order by app_id')).toEqual([
      { app_id: 'c-1', owner_id: null, room: 'game:g-1' },
      { app_id: 'p-1', owner_id: 'a-rosa', room: 'game:g-1' },
      { app_id: 'p-2', owner_id: 'a-tam', room: 'account:a-tam' }
    ])
    // Discord's own name for them, which the bot writes feedback under.
    expect(row('select sender from feedback')).toEqual([{ sender: `discord:${ROSA}` }])
    expect(kept.get('game/g-1')?.tables).toEqual({
      members: [{ user_id: 'a-rosa' }, { user_id: 'a-tam' }, { user_id: sol }],
      ops: [{ id: 'o-1', author: '999999999999999999' }]
    })
    expect(kept.get('account/a-tam')?.tables.units).toEqual([{ id: 'p-1', owner_id: 'a-tam' }])
    // The rooms from before stay, unread, and every room is in the archive as it was.
    expect(kept.get(`account/${SOL}`)).toEqual(before.get(`account/${SOL}`) as RoomDump)
    expect(archived.size).toBe(4)
    // Asked again, it changes nothing.
    did = []
    expect((await asked('move'))?.problems).toEqual(['move: Error: the move has already run'])
    expect(did).toEqual([])
    expect(state()).toEqual({ ...RESTING, moved: 1 })
  })

  it('undoes itself when a room fails, and can run again', async () => {
    const before = structuredClone([...kept])
    broken.add('g-1')
    // The Game's own load fails; its undo loads it too, so it stays paused until the room is back.
    expect(await asked('move')).toMatchObject({ ok: false })
    expect(state()).toMatchObject({ moved: 0, paused: 1, beat_at: 0, changing: 1 })
    broken.clear()
    expect(await runPersonMove(deps())).toMatchObject({ ask: 'undo', ok: true })
    expect(state()).toEqual(RESTING)
    expect([...kept]).toEqual(before)
    expect(row('select * from person_ids')).toEqual([])
    expect(await asked('move')).toMatchObject({ ok: true })
  })

  it('is undone when the last batch fails', async () => {
    const before = structuredClone([...kept])
    const failing = { ...db, batch: async () => Promise.reject(new Error('database away')) }
    const report = await asked('move', { db: failing as never })
    expect(report).toMatchObject({ ok: false, problems: ['move: Error: database away'] })
    expect(state()).toEqual(RESTING)
    expect([...kept]).toEqual(before)
  })

  it('stands when the last batch landed though its answer was lost', async () => {
    const lossy = {
      ...db,
      batch: async (statements: Parameters<typeof db.batch>[0]) => {
        await db.batch(statements)
        throw new Error('answer lost')
      }
    }
    expect(await asked('move', { db: lossy })).toMatchObject({ ok: true })
    // Nothing is left for the next minute to take for a run that died.
    clock += 200_000
    expect(await runPersonMove(deps())).toBeNull()
    expect(state()).toEqual({ ...RESTING, moved: 1 })
    expect(kept.has('account/a-rosa')).toBe(true)
  })

  it('waits for a run that is alive, and undoes one that died while saving was paused', async () => {
    const dead = `run = 'r-1', paused = 1, beat_at = ${NOW}`
    db.sqlite.exec(`update person_move set ${dead}`)
    clock = NOW + 60_000
    expect(await runPersonMove(deps())).toBeNull()
    clock = NOW + 121_000
    expect(await runPersonMove(deps())).toMatchObject({ ask: 'undo', run: 'r-1', ok: true })
    expect(state()).toEqual(RESTING)
    expect(did).toEqual([])
  })

  it('stops writing once another run has taken over from it, however late', async () => {
    const before = structuredClone([...kept])
    const stalled: MoveRooms = {
      ...rooms,
      load: async (kind, name, dump) => {
        await rooms.load(kind, name, dump)
        if (name !== 'g-1' || clock !== NOW) return
        // Two minutes pass in this one call; the next minute's run undoes the move.
        clock += 130_000
        expect(await runPersonMove(deps())).toMatchObject({ ask: 'undo', ok: true })
      }
    }
    const report = await asked('move', { rooms: stalled })
    expect(report?.ok).toBe(false)
    expect(state()).toEqual(RESTING)
    expect([...kept]).toEqual(before)
    expect(row('select * from person_ids')).toEqual([])
  })

  it('leaves nothing behind it when taken over between two stages', async () => {
    const real = db.prepare.bind(db)
    let undone = false
    const stalled = {
      ...db,
      prepare: (sql: string) => {
        // The other run is done with it by the time this one says it is changing rooms.
        if (sql.includes('set changing = 1') && !undone) {
          undone = true
          db.sqlite.exec('update person_move set run = null, holder = null, paused = 0')
        }
        return real(sql)
      }
    }
    expect((await asked('move', { db: stalled }))?.ok).toBe(false)
    expect(undone).toBe(true)
    expect(state()).toMatchObject({ moved: 0, paused: 0, changing: 0 })
  })

  it('cannot turn the site over once another run holds the move', async () => {
    const late = {
      ...db,
      batch: async (statements: Parameters<typeof db.batch>[0]) => {
        db.sqlite.exec(`update person_move set holder = 'another'`)
        return db.batch(statements)
      }
    }
    expect((await asked('move', { db: late }))?.ok).toBe(false)
    expect(state()).toMatchObject({ moved: 0 })
    expect(row('select * from person_ids')).toEqual([])
  })

  it('takes a Game whose rows had not landed, once held', async () => {
    noted = { [ROSA]: ['g-1', 'g-2', 'g-ended'] }
    kept.set('game/g-2', { ...GAME, tables: { members: [{ user_id: ROSA }] } })
    onHold = name => {
      if (name === 'g-2')
        db.sqlite.exec(`
          insert into games (game_id, name, updated_at) values ('g-2', 'New', 1);
          insert into memberships (game_id, discord_id, mediator, organizer) values ('g-2', '${ROSA}', 1, 0)`)
    }
    expect(await asked('move')).toMatchObject({ ok: true, counts: { games: 2 } })
    expect(kept.get('game/g-2')?.tables.members).toEqual([{ user_id: 'a-rosa' }])
    expect(kept.has('game/g-ended')).toBe(false)
  })

  it('keeps nothing of somebody whose deletion ends while it runs', async () => {
    const deleting: MoveRooms = {
      ...rooms,
      load: async (kind, name, dump) => {
        await rooms.load(kind, name, dump)
        if (name === 'a-tam') db.sqlite.exec(`delete from accounts where account_id = 'a-tam'`)
      }
    }
    expect(await asked('move', { rooms: deleting })).toMatchObject({ ok: true })
    expect(kept.has('account/a-tam')).toBe(false)
    expect(row(`select 1 from person_ids where person_id = 'a-tam'`)).toEqual([])
  })

  it('makes no account for somebody who only bound a channel here', async () => {
    db.sqlite.exec(
      `insert into channel_bindings (channel_id, game_id, bound_by, bound_at) values ('c', 'g-1', '555555555555555555', 1)`
    )
    expect(await asked('move')).toMatchObject({ ok: true, counts: { people: 3 } })
    expect(row('select bound_by from channel_bindings')).toEqual([
      { bound_by: '555555555555555555' }
    ])
  })

  it('stops before changing anything when a unit is still moving between rooms', async () => {
    offersOut = 1
    expect(await asked('move')).toMatchObject({ ok: false })
    expect(state()).toEqual(RESTING)
    expect(did.every(act => act.startsWith('hold'))).toBe(true)
  })

  it('stops when a room would keep an old name, or somebody has two', async () => {
    kept.set('game/g-1', { ...GAME, tables: { plan: [{ body: `ask|${ROSA}` }] } })
    const kept1 = await asked('move')
    expect(kept1?.problems).toContain('game g-1 plan.body keeps an old name')
    expect(state()).toEqual(RESTING)
    kept.set('game/g-1', GAME)
    db.sqlite.exec(
      `update accounts set discord_id = '444444444444444444' where account_id = 'a-tam'`
    )
    expect((await asked('move'))?.problems[0]).toContain('second name')
    expect(state()).toEqual(RESTING)
  })
})

describe('rehearsing the move', () => {
  it('that died is swept of its scratch rooms, and a move asked for meanwhile waits', async () => {
    kept.set(`account/rehearsal:${ROSA}`, shelf(ROSA))
    kept.set('game/rehearsal:g-1', GAME)
    db.sqlite.exec(`update person_move set run = 'r-1', beat_at = ${NOW - 121_000}, ask = 'move'`)
    const failing = { ...rooms, retire: async () => Promise.reject(new Error('room away')) }
    expect(await runPersonMove(deps({ rooms: failing }))).toMatchObject({ ask: 'sweep', ok: false })
    expect(await runPersonMove(deps())).toMatchObject({ ask: 'sweep', ok: true })
    expect([...kept.keys()].filter(name => name.includes('rehearsal:'))).toEqual([])
    expect(state()).toEqual({ ...RESTING, ask: 'move' })
    expect(await runPersonMove(deps())).toMatchObject({ ask: 'move', ok: true })
  })

  it('works on scratch rooms and a batch rolled back, changing nothing', async () => {
    const before = structuredClone([...kept])
    const tables = () =>
      ['accounts', 'memberships', 'public_sheets'].map(t => row(`select * from ${t}`))
    const rows = tables()
    const report = await asked('rehearse')
    expect(report).toMatchObject({
      ok: true,
      problems: [],
      counts: { people: 3, withoutAccount: 1 }
    })
    expect([...kept]).toEqual(before)
    expect(tables()).toEqual(rows)
    expect(state()).toEqual(RESTING)
    expect(did.every(act => act.includes('/rehearsal:'))).toBe(true)
    expect(JSON.parse(String(row('select report from person_move')[0]?.report))).toEqual(
      JSON.parse(JSON.stringify(report))
    )
  })
})
