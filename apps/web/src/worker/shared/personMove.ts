/**
 * The move of everybody here to one id for good, their account's
 * (docs/architecture/rooms.md, "Who a person is"). Run by the Worker's
 * every-minute cron when `person_move.ask` says so, and otherwise nothing:
 *
 *   - `rehearse`: every room copied to a scratch room, renamed there and
 *     compared, and the shared rows' rewrite tried and rolled back. Nothing a
 *     player has is changed, nor is anything paused.
 *   - `move`: saving pauses, every room is backed up to the archive and read
 *     back, each account room is copied to the room its account id names, each
 *     Game room is rewritten in place, and one database batch rewrites the shared
 *     rows and turns the site over. That batch is the point of no return:
 *     anything failing before it is undone (`undo`), by itself.
 *   - `undo`: what an interrupted move left, put back from its backup.
 *
 * The rooms people had before are left as they were, read by nobody, until
 * their player deletes the account (`accountDeletion.ts`).
 */

import type { RoomDump } from 'kithtown/kith/worker/rooms'
import { archiveKey } from 'kithtown/kith/worker/rooms'
import type { Account } from 'kithtown/worker/auth'
import { accountForPerson, accountIdOfPerson, personOfAccount } from 'kithtown/worker/auth'
import type { Sql } from 'kithtown/worker/d1'
import { HAND_OFF } from '../auth'
import type { ArchiveBucket, RoomKind } from './backups'
import type { SharedDb, SharedStatement } from './db'
import { leftBehind, NAME, renamed, sameRoom } from './personRename'

/** Every column of the shared database that names a person, by table. */
export const PERSON_COLUMNS = [
  ['memberships', 'discord_id'],
  ['public_sheets', 'owner_id'],
  ['homebrew_patterns', 'owner_id'],
  ['homebrew_reports', 'reporter_id'],
  ['crew_patterns', 'owner_id'],
  ['account_totals', 'discord_id'],
  ['channel_bindings', 'bound_by'],
  ['kith_provisions', 'discord_id'],
  ['kith_adoptions', 'discord_id'],
  ['kith_seat_asks', 'discord_id']
] as const

/**
 * The columns that say somebody has things here, so gets an account when they
 * have none. The others can outlast a deleted account, which stays deleted.
 */
const HOLDING = PERSON_COLUMNS.filter(([table]) =>
  ['memberships', 'public_sheets', 'homebrew_patterns', 'crew_patterns', 'account_totals'].includes(
    table
  )
)

/** `sweep` is never asked for: it clears the scratch rooms of a rehearsal that died. */
type Ask = 'rehearse' | 'move' | 'undo' | 'sweep'

/** A room as the move reaches it (`../roomStubs.ts` `moveRooms`). */
export type MoveRooms = {
  hold(kind: RoomKind, name: string): Promise<number>
  dump(kind: RoomKind, name: string): Promise<RoomDump>
  load(kind: RoomKind, name: string, dump: RoomDump): Promise<void>
  retire(kind: RoomKind, name: string): Promise<void>
  /** Every Game an account room noted its player in, landed in the shared database or not. */
  gameIds(name: string): Promise<string[]>
}

export type MoveDeps = {
  db: SharedDb
  sql: Sql
  archive: ArchiveBucket
  rooms: MoveRooms
  now?: () => number
  wait?: (ms: number) => Promise<unknown>
}

type Row = {
  moved: number
  paused: number
  ask: Ask | null
  run: string | null
  beat_at: number | null
  changing: number
  holder: string | null
}

/** What a run writes to `person_move.report`. */
export type MoveReport = {
  ask: Ask
  run: string
  ok: boolean
  /** Milliseconds each stage took. */
  took: Record<string, number>
  counts: Record<string, number>
  problems: string[]
}

/** Requests that began before the pause finish in this long: Kith.town and the bot get 10 s each to answer one. */
const DRAIN_MS = 30_000
/** A run that has not said it is alive for this long is over. */
const STALE_MS = 120_000
const BEAT_MS = 10_000
/** How many rooms are worked on at once. */
const AT_ONCE = 8
/** A scratch room's name in a rehearsal. */
const SCRATCH = 'rehearsal:'

const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))

/** One run: its clock, its beat and its report. */
class Run {
  readonly took: Record<string, number> = {}
  readonly counts: Record<string, number> = {}
  readonly problems: string[] = []
  private beat = 0
  /** This run and no other: an undo goes by the run it undoes. */
  readonly holder = crypto.randomUUID()

  constructor(
    readonly deps: MoveDeps,
    readonly ask: Ask,
    readonly id: string
  ) {}

  now(): number {
    return (this.deps.now ?? Date.now)()
  }

  async stage<T>(name: string, work: () => Promise<T>): Promise<T> {
    const from = this.now()
    try {
      return await work()
    } finally {
      this.took[name] = this.now() - from
    }
  }

  /**
   * Say the run is alive, at most every `BEAT_MS`. Throws once another run has
   * taken over from it as dead: nothing more is this one's to write.
   */
  async alive(): Promise<void> {
    const now = this.now()
    if (now - this.beat < BEAT_MS) return
    const still = await this.deps.db
      .prepare('update person_move set beat_at = ?1 where id = 1 and holder = ?2 returning id')
      .bind(now, this.holder)
      .first<{ id: number }>()
    if (still === null) throw new Error('another run took over')
    this.beat = now
  }

  /** `work` on every item, a few at once; the first failure ends it. */
  async each<T>(items: readonly T[], work: (item: T) => Promise<void>): Promise<void> {
    const queue = [...items]
    const one = async () => {
      for (let item = queue.shift(); item !== undefined; item = queue.shift()) {
        try {
          await this.alive()
          await work(item)
        } catch (error) {
          queue.length = 0
          throw error
        }
      }
    }
    // Every worker is waited for, so an undo never races one still writing.
    const done = await Promise.allSettled(Array.from({ length: AT_ONCE }, one))
    const failed = done.find(d => d.status === 'rejected')
    if (failed !== undefined) throw failed.reason
  }

  report(ok: boolean): MoveReport {
    const { ask, id, took, counts, problems } = this
    return { ask, run: id, ok, took, counts, problems: problems.slice(0, 50) }
  }
}

const read = (db: SharedDb) =>
  db
    .prepare(
      'select moved, paused, ask, run, beat_at, changing, holder from person_move where id = 1'
    )
    .first<Row>()

/** Run what is asked for, or undo what a run that died left; null when there is nothing to do. */
export async function runPersonMove(deps: MoveDeps): Promise<MoveReport | null> {
  const now = (deps.now ?? Date.now)()
  const row = await read(deps.db)
  if (row === null) return null
  if (row.run !== null && now - (row.beat_at ?? 0) < STALE_MS) return null
  // A run that died while saving was paused: put back before anything else is asked.
  const ask: Ask | null = row.paused === 1 ? 'undo' : row.run !== null ? 'sweep' : row.ask
  if (ask === null) return null
  // An undo keeps the dead run's id, which names its backup. A sweep leaves what is asked for.
  const id =
    ask === 'undo' && row.run !== null
      ? row.run
      : `${new Date(now).toISOString().slice(0, 16).replaceAll(':', '-')}-${ask}`
  const run = new Run(deps, ask, id)
  const claimed = await deps.db
    .prepare(
      `update person_move set ask = case when ?5 = 'sweep' then ask end, run = ?1, beat_at = ?2, holder = ?4
       where id = 1 and (run is null or coalesce(beat_at, 0) = ?3) returning run`
    )
    .bind(id, now, row.beat_at ?? 0, run.holder, ask)
    .first<{ run: string }>()
  if (claimed === null) return null
  let ok = false
  try {
    if (ask === 'rehearse') await rehearse(run)
    else if (ask === 'move') await move(run)
    else if (ask === 'sweep') await sweep(run)
    else await undo(run)
    ok = ask !== 'rehearse' || run.problems.length === 0
  } catch (error) {
    run.problems.unshift(`${ask}: ${String(error)}`)
    if (ask === 'move') ok = await settle(run)
  }
  const report = run.report(ok)
  // Still paused, the undo failed; and a failed sweep left copies. A beat of 0 has the next minute try again.
  const again = ask === 'sweep' && !ok ? 1 : 0
  await deps.db
    .prepare(
      `update person_move set report = ?1, run = case when paused = 1 or ?3 = 1 then run end,
         beat_at = case when paused = 1 or ?3 = 1 then 0 end, holder = null where id = 1 and holder = ?2`
    )
    .bind(JSON.stringify(report), run.holder, again)
    .run()
  return report
}

/** After a move threw: true when its last batch had landed all the same, else undone. */
async function settle(run: Run): Promise<boolean> {
  try {
    if ((await read(run.deps.db))?.moved === 1) return true
    await run.stage('undo', () => undo(run))
  } catch (error) {
    run.problems.push(`undo: ${String(error)}`)
  }
  return false
}

/** Everybody the shared database says has things here. */
async function holders(db: SharedDb): Promise<Set<string>> {
  // A query a column: D1 takes five selects in one at most.
  const names = new Set<string>()
  for (const query of [
    ...HOLDING.map(([table, column]) => `select distinct ${column} as name from ${table}`),
    `select distinct substr(room, 9) as name from public_sheets where room like 'account:%'`
  ]) {
    const { results } = await db.prepare(query).all<{ name: string | null }>()
    for (const { name } of results) if (name !== null) names.add(name)
  }
  return names
}

/** Every Game the shared database lists or seats somebody in. */
async function gamesListed(db: SharedDb): Promise<string[]> {
  const { results } = await db
    .prepare('select game_id as name from games union select game_id from memberships')
    .all<{ name: string }>()
  return results.map(game => game.name)
}

/** The Games people's own rooms noted and the shared database does not list: ended, or never landed. */
async function gamesUnlisted(run: Run, people: Iterable<string>): Promise<string[]> {
  const listed = new Set(await gamesListed(run.deps.db))
  const noted = new Set<string>()
  await run.each([...people], async name => {
    for (const id of await run.deps.rooms.gameIds(name)) if (!listed.has(id)) noted.add(id)
  })
  return [...noted]
}

/**
 * Everybody the shared database names, with their account: found, or with
 * `make` made as their first sign-in would make it (somebody whose things are
 * here from before sign-in was; without one, their first sign-in after the move
 * would open an empty room). Answers each name in use before the move, and the
 * account id taking its place.
 */
async function everyone(run: Run, make: boolean): Promise<Map<string, string>> {
  const { db, sql } = run.deps
  const ids = new Map<string, string>()
  // One read for them all: a Worker gets 1,000 D1 queries a run.
  const accounts = await db
    .prepare(
      `select account_id as accountId, discord_id as discordId, test_email as testEmail,
         central_id as centralId from accounts`
    )
    .all<Pick<Account, 'accountId' | 'discordId' | 'testEmail' | 'centralId'>>()
  for (const account of accounts.results)
    ids.set(await personOfAccount(account as Account, HAND_OFF.trusts), account.accountId)
  if (ids.size !== accounts.results.length) throw new Error('two accounts go by one name')
  const taken = new Set(ids.values())
  let without = 0
  for (const name of await holders(db)) {
    if (ids.has(name)) continue
    without += 1
    if (!NAME.test(name)) throw new Error(`a name of no known shape: ${name}`)
    const known = await accountIdOfPerson(sql, name, HAND_OFF)
    const accountId =
      known ??
      (make
        ? (await accountForPerson(sql, name, { name: null, avatarUrl: null }, run.now(), HAND_OFF))
            .accountId
        : crypto.randomUUID())
    // Two names for one account would be two rooms becoming one.
    if (taken.has(accountId)) throw new Error(`${name} is a second name for account ${accountId}`)
    taken.add(accountId)
    ids.set(name, accountId)
    await run.alive()
  }
  const odd = [...ids.keys()].find(name => !NAME.test(name))
  if (odd !== undefined) throw new Error(`a name of no known shape: ${odd}`)
  Object.assign(run.counts, {
    people: ids.size,
    accountsMade: make ? without : 0,
    withoutAccount: without
  })
  return ids
}

/** The shared rows' rewrite, as one batch's statements, `last` the last of them. */
function rewrite(db: SharedDb, ids: Map<string, string>, last: SharedStatement): SharedStatement[] {
  return [
    db.prepare('delete from person_ids'),
    db
      .prepare('insert into person_ids (old_id, person_id) select key, value from json_each(?1)')
      .bind(JSON.stringify(Object.fromEntries(ids))),
    ...PERSON_COLUMNS.map(([table, column]) =>
      db.prepare(
        `update ${table} set ${column} = (select person_id from person_ids where old_id = ${column})
         where ${column} in (select old_id from person_ids)`
      )
    ),
    db.prepare(
      `update public_sheets set room = 'account:' ||
         (select person_id from person_ids where old_id = substr(room, 9))
       where room like 'account:%' and substr(room, 9) in (select old_id from person_ids)`
    ),
    last
  ]
}

/** `dump` renamed, what it still says of an old name noted. */
function rename(run: Run, dump: RoomDump, ids: Map<string, string>, where: string): RoomDump {
  const { dump: after, places } = renamed(dump, ids)
  // Where names were found, for whoever reads the rehearsal.
  for (const place of places) {
    const key = `${where.split(' ')[0]} ${place}`
    run.counts[key] = (run.counts[key] ?? 0) + 1
  }
  for (const cell of leftBehind(after, ids)) run.problems.push(`${where} ${cell} keeps an old name`)
  return after
}

/** Load `dump` into a room and read it back the same. */
async function loaded(run: Run, kind: RoomKind, name: string, dump: RoomDump): Promise<void> {
  const { rooms } = run.deps
  await run.alive()
  await rooms.load(kind, name, dump)
  if (!sameRoom(await rooms.dump(kind, name), dump))
    throw new Error(`${kind} ${name} did not read back as written`)
}

/** Back a room up to the archive and read the copy back. */
async function backedUp(run: Run, kind: RoomKind, name: string): Promise<RoomDump> {
  const { archive, rooms } = run.deps
  const dump = await rooms.dump(kind, name)
  const text = JSON.stringify(dump)
  const key = archiveKey(run.id, { kind, name })
  await archive.put(key, text, { httpMetadata: { contentType: 'application/json' } })
  if ((await (await archive.get(key))?.text()) !== text)
    throw new Error(`the backup of ${kind} ${name} did not read back`)
  run.counts.bytes = (run.counts.bytes ?? 0) + text.length
  run.counts.rooms = (run.counts.rooms ?? 0) + 1
  return dump
}

/** Empty every scratch room a rehearsal that died can have left. */
async function sweep(run: Run): Promise<void> {
  const { db, rooms } = run.deps
  const ids = await everyone(run, false)
  await run.each([...ids.keys()], name => rooms.retire('account', `${SCRATCH}${name}`))
  await run.each(await gamesListed(db), name => rooms.retire('game', `${SCRATCH}${name}`))
}

async function rehearse(run: Run): Promise<void> {
  const { db, rooms } = run.deps
  const ids = await run.stage('people', () => everyone(run, false))
  const games = await gamesListed(db)
  run.counts.games = games.length
  run.counts.gamesUnlisted = (await gamesUnlisted(run, ids.keys())).length
  const scratch = async (kind: RoomKind, name: string) => {
    const after = rename(run, await backedUp(run, kind, name), ids, `${kind} ${name}`)
    try {
      await loaded(run, kind, `${SCRATCH}${name}`, after)
    } finally {
      await rooms.retire(kind, `${SCRATCH}${name}`)
    }
  }
  await run.stage('accounts', () => run.each([...ids.keys()], name => scratch('account', name)))
  await run.stage('games', () => run.each(games, name => scratch('game', name)))
  await run.stage('database', async () => {
    // The last statement breaks the table's one-row check, so the batch rolls back whole.
    const refuse = db.prepare('insert into person_move (id) values (2)')
    const landed = await db.batch(rewrite(db, ids, refuse)).then(
      () => true,
      error => {
        if (!/check constraint/i.test(String(error))) throw error
        return false
      }
    )
    const kept = await db.prepare('select count(*) as n from person_ids').first<{ n: number }>()
    if (landed || kept?.n !== 0) throw new Error('the rehearsed rewrite was not rolled back')
  })
}

/** Set `what` on the move's row, or throw when another run took over from this one. */
async function own(run: Run, what: string): Promise<void> {
  const still = await run.deps.db
    .prepare(`update person_move set ${what} where id = 1 and holder = ?1 returning id`)
    .bind(run.holder)
    .first<{ id: number }>()
  if (still === null) throw new Error('another run took over')
}

/** Somebody whose deletion ended while the rooms were copied stays deleted: nothing of theirs is kept. */
async function leaveDeleted(run: Run, ids: Map<string, string>): Promise<void> {
  const { db, rooms } = run.deps
  const { results } = await db
    .prepare('select account_id as id from accounts')
    .all<{ id: string }>()
  const accounts = new Set(results.map(account => account.id))
  for (const [name, id] of [...ids]) {
    if (accounts.has(id)) continue
    await rooms.retire('account', id)
    ids.delete(name)
  }
}

async function move(run: Run): Promise<void> {
  const { db, rooms } = run.deps
  if ((await read(db))?.moved === 1) throw new Error('the move has already run')
  await own(run, 'paused = 1, changing = 0')
  await run.stage('drain', () => (run.deps.wait ?? sleep)(DRAIN_MS))
  const ids = await run.stage('people', () => everyone(run, true))
  const hold = (kind: RoomKind, names: readonly string[]) =>
    run.each(names, async name => {
      const out = await rooms.hold(kind, name)
      if (out > 0) throw new Error(`${kind} ${name} has ${out} unit(s) still on the move`)
    })
  const games = await run.stage('hold', async () => {
    await hold('account', [...ids.keys()])
    // A Game whose rows never landed writes them as it is held, and is listed after.
    await hold('game', [...(await gamesListed(db)), ...(await gamesUnlisted(run, ids.keys()))])
    // Settling a Game's offers can have a player's room write its rows again.
    await hold('account', [...ids.keys()])
    const late = [...(await holders(db))].find(name => !ids.has(name))
    if (late !== undefined) throw new Error(`${late} came to be named as the rooms were held`)
    return gamesListed(db)
  })
  run.counts.games = games.length
  await run.stage('games backup', () =>
    run.each(games, async name => {
      rename(run, await backedUp(run, 'game', name), ids, `game ${name}`)
    })
  )
  await own(run, 'changing = 1')
  // The room an account id names is new: writing it changes nothing anybody reads yet.
  await run.stage('accounts', () =>
    run.each([...ids], async ([name, id]) => {
      const after = rename(run, await backedUp(run, 'account', name), ids, `account ${name}`)
      await loaded(run, 'account', id, after)
    })
  )
  if (run.problems.length > 0) throw new Error('some rooms would keep an old name')
  await run.stage('games', () =>
    run.each(games, async name => {
      const { dump } = renamed(await rooms.dump('game', name), ids)
      await loaded(run, 'game', name, dump)
    })
  )
  await leaveDeleted(run, ids)
  await run.stage('database', () =>
    db.batch([
      // Taken over as dead: this breaks the one-row check, and the batch rolls back whole.
      db
        .prepare(
          `insert into person_move (id)
           select 2 where not exists (select 1 from person_move where holder = ?1 and paused = 1)`
        )
        .bind(run.holder),
      ...rewrite(
        db,
        ids,
        // Over once this lands, whatever becomes of the run: only its report is left to write.
        db.prepare(
          `update person_move set moved = 1, paused = 0, changing = 0, run = null, beat_at = null
           where id = 1`
        )
      )
    ])
  )
}

/** Put back what a move changed before its last batch, from its backup, and let saving go on. */
async function undo(run: Run): Promise<void> {
  const { db, archive, rooms } = run.deps
  const row = await read(db)
  if (row?.holder !== run.holder) throw new Error('another run took over')
  if (row.moved === 1) throw new Error('the move is done: nothing to undo')
  if (row.changing === 1) {
    await run.each(await gamesListed(db), async name => {
      const kept = await archive.get(archiveKey(run.id, { kind: 'game', name }))
      if (kept === null) throw new Error(`no backup of game ${name}`)
      await loaded(run, 'game', name, JSON.parse(await kept.text()) as RoomDump)
    })
    // Nobody reads a room by account id before the move: only this one wrote them.
    const accounts = await db
      .prepare('select account_id as name from accounts')
      .all<{ name: string }>()
    await run.each(accounts.results, ({ name }) => rooms.retire('account', name))
  }
  await own(run, 'paused = 0, changing = 0')
}
