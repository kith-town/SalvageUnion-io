import type { D1Migration } from 'cloudflare:test'
import { applyD1Migrations } from 'cloudflare:test'
import { env } from 'cloudflare:workers'
import { d1Sql } from 'kithtown/worker/d1'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { pilotFixture } from '../src/components/__tests__/fixtures'
import { answerBot } from '../src/worker/botGateway'
import type { GameRoomStub } from '../src/worker/roomStubs'
import { moveRooms, rooms } from '../src/worker/roomStubs'
import { deleteRoomAccount } from '../src/worker/shared/accountDeletion'
import type { ArchiveBucket } from '../src/worker/shared/backups'
import type { SharedDb } from '../src/worker/shared/db'
import type { CallDeps } from '../src/worker/shared/gameCalls'
import { gameCall } from '../src/worker/shared/gameCalls'
import { provision, seat, seated } from '../src/worker/shared/kithSite'
import { moveState, named } from '../src/worker/shared/people'
import type { MoveDeps } from '../src/worker/shared/personMove'
import { runPersonMove } from '../src/worker/shared/personMove'

/** The move to account ids over real rooms: undone, rehearsed, run, and played on after. */

const { SHARED, ARCHIVE, TEST_MIGRATIONS } = env as unknown as {
  SHARED: D1Database
  ARCHIVE: ArchiveBucket
  TEST_MIGRATIONS: D1Migration[]
}

const db = SHARED as unknown as SharedDb
const game = (gameId: string) => rooms().GameRoom.getByName(gameId) as unknown as GameRoomStub
const account = (person: string) => rooms().AccountRoom.getByName(person)
const shelfOf = async (person: string): Promise<string[]> => {
  const units = await (account(person) as unknown as GameRoomStub).unitsFor(person)
  return units.map(u => u.id)
}

const MORGAN = { accountId: 'a-morgan', discordId: '111111111111111111' }
/** Signs in with email: Kith's account is the only name anybody knows them by. */
const TAM = { accountId: 'a-tam', discordId: 'account:0b0d3f7e-3c5e-4a52-9d6e-0a1b2c3d4e5f' }
/** Here from before sign-in was: things on their Shelf, and no account. */
const SOL = '333333333333333333'
const RILEY = {
  discordId: '444444444444444444',
  name: 'Riley',
  avatarUrl: null,
  aliases: [],
  kithCampaignId: 'hollow-crown',
  gm: MORGAN.discordId
}

const deps: CallDeps & { sql: ReturnType<typeof d1Sql> } = {
  db,
  sql: d1Sql(SHARED as never),
  game,
  account: account as never,
  bot: undefined,
  newId: () => crypto.randomUUID()
}

type Who = { accountId: string; discordId: string }

/** One call as the Worker makes it: the caller named as the rooms name them now. */
async function call<T = unknown>(who: Who, name: string, args: object): Promise<T> {
  const answer = await gameCall(name, args, await named(db, who), deps)
  if (answer === null || !answer.ok) throw new Error(JSON.stringify(answer))
  return answer.value as T
}

const pilot = (id: string) =>
  pilotFixture({ id, name: id, callsign: id, classRef: 'salvager' }) as never

async function asked(ask: string, over: Partial<MoveDeps> = {}) {
  await SHARED.prepare('update person_move set ask = ?1').bind(ask).run()
  return runPersonMove({
    db,
    sql: deps.sql,
    archive: ARCHIVE,
    rooms: moveRooms(),
    wait: async () => undefined,
    ...over
  })
}

let gameId: string

beforeAll(async () => {
  await applyD1Migrations(SHARED, TEST_MIGRATIONS)
  await SHARED.batch([
    SHARED.prepare(
      "insert into accounts (account_id, discord_id, name, created_at, updated_at) values ('a-morgan', ?1, 'Morgan', 1, 1)"
    ).bind(MORGAN.discordId),
    SHARED.prepare(
      "insert into accounts (account_id, central_id, name, created_at, updated_at) values ('a-tam', ?1, 'Tam', 1, 1)"
    ).bind(`kith:${TAM.discordId.slice(8)}`)
  ])
  gameId = (
    await provision(
      {
        discordId: MORGAN.discordId,
        name: 'Morgan',
        avatarUrl: null,
        aliases: [],
        kithCampaignId: 'hollow-crown',
        campaignName: 'The Hollow Crown'
      },
      deps
    )
  ).gameId
  const code = await call(MORGAN, 'invites.reset', { gameId })
  await call(TAM, 'invites.redeem', { code })
  await game(gameId).act(TAM.discordId, 'createUnit', {
    id: 'p-tam',
    kind: 'pilot',
    body: pilot('p-tam')
  })
  const sol = account(SOL) as unknown as { accept(...args: unknown[]): Promise<void> }
  await sol.accept(
    {
      leaseId: 'seed',
      from: { kind: 'game', gameId: 'g-old' },
      unit: {
        id: 'p-sol',
        kind: 'pilot',
        ownerId: SOL,
        body: pilot('p-sol'),
        headSeq: 0,
        fieldSeqs: {},
        publicRead: true
      },
      ops: [],
      links: [],
      seat: null
    },
    SOL,
    1
  )
  await vi.waitFor(
    async () =>
      expect(
        await SHARED.prepare('select 1 from account_totals where discord_id = ?1').bind(SOL).first()
      ).not.toBeNull(),
    { timeout: 2000, interval: 20 }
  )
})

const everything = async () => [
  await game(gameId).act(MORGAN.discordId, 'members', undefined as never),
  await game(gameId).unitsFor(TAM.discordId),
  await shelfOf(SOL),
  (await SHARED.prepare('select * from memberships order by discord_id').all()).results,
  (await SHARED.prepare('select kind, app_id, owner_id, room from public_sheets').all()).results
]

describe('the move to account ids', () => {
  it('rehearses on copies, and undoes a move that fails, changing nothing', async () => {
    const before = await everything()
    const rehearsal = await asked('rehearse')
    expect(rehearsal).toMatchObject({ ok: true, problems: [], counts: { people: 3, games: 1 } })
    expect(await everything()).toEqual(before)

    const failing = { ...moveRooms(), load: moveRooms().load }
    let games = 0
    failing.load = async (kind, name, dump) => {
      await moveRooms().load(kind, name, dump)
      // Written, and then the answer is lost: the undo writes the backup over it.
      if (kind === 'game' && games++ === 0) throw new Error('connection lost')
    }
    const report = await asked('move', { rooms: failing })
    expect(report).toMatchObject({ ok: false, problems: ['move: Error: connection lost'] })
    expect(await moveState(db)).toEqual({ moved: false, paused: false })
    expect(await everything()).toEqual(before)
  })

  it('closes a player’s socket for their page to open again, and names everybody anew', async () => {
    const socket = async (person: string) => {
      const res = await (game(gameId) as unknown as { fetch: typeof fetch }).fetch(
        'https://room/',
        { headers: { upgrade: 'websocket', 'x-su-member': person } }
      )
      const ws = res.webSocket
      if (ws === null) throw new Error('no socket')
      ws.accept()
      return ws
    }
    const ws = await socket(MORGAN.discordId)
    const closed = new Promise<number>(resolve =>
      ws.addEventListener('close', e => resolve(e.code))
    )
    const report = await asked('move')
    expect(report).toMatchObject({ ok: true, problems: [] })
    expect(await closed).toBe(1012)
    expect(await moveState(db)).toEqual({ moved: true, paused: false })

    const members = await game(gameId).act('a-morgan', 'members', undefined as never)
    expect(members).toMatchObject({
      ok: true,
      value: [{ userId: 'a-morgan', mediator: true }, { userId: 'a-tam' }]
    })
    // Heard again: a page's socket opened after the move plays on.
    const again = await socket('a-tam')
    const heard: { type: string }[] = []
    again.addEventListener('message', e => heard.push(JSON.parse(String(e.data))))
    const op = {
      id: crypto.randomUUID(),
      unitId: 'p-tam',
      baseSeq: 0,
      at: Date.now(),
      kind: 'manual',
      source: 'live-sheet',
      patch: { motto: 'Still here' }
    }
    again.send(JSON.stringify({ type: 'ops', ops: [op] }))
    await vi.waitFor(() => expect(heard.map(m => m.type)).toContain('ack'), { timeout: 2000 })
    again.close(1000)
  })

  it('finds each player’s Games and names by their account', async () => {
    expect(await call(TAM, 'games.listMine', {})).toMatchObject([{ _id: gameId, mediator: false }])
    expect(await call(TAM, 'games.names', { gameId })).toEqual({
      'a-morgan': 'Morgan',
      'a-tam': 'Tam'
    })
    expect(await call(TAM, 'entities.locate', { kind: 'pilot', id: 'p-tam' })).toMatchObject({
      gameId,
      mayEdit: true
    })
    // Home from the Game to the Training Bay their account id names.
    await call(TAM, 'entities.move', { kind: 'pilot', appId: 'p-tam', gameId: null })
    expect(await shelfOf('a-tam')).toEqual(['p-tam'])
  })

  it('gave somebody with things here and no account one, which their first sign-in opens', async () => {
    const found = await SHARED.prepare('select account_id from accounts where discord_id = ?1')
      .bind(SOL)
      .first<{ account_id: string }>()
    const id = found?.account_id ?? ''
    expect(await shelfOf(id)).toEqual(['p-sol'])
    const sheet = await SHARED.prepare(
      "select owner_id, room from public_sheets where app_id = 'p-sol'"
    ).first()
    expect(sheet).toMatchObject({ room: `account:${id}` })
    // Its room writes its own row again under the same name.
    await (account(id) as unknown as GameRoomStub).republish()
    const rows = await SHARED.prepare("select room from public_sheets where app_id = 'p-sol'").all()
    expect(rows.results).toEqual([{ room: `account:${id}` }])
  })

  it('answers Kith.town and the bot by the names they know', async () => {
    const ask = { ...RILEY, discordId: TAM.discordId }
    expect(await seated(db, deps.sql, ask)).toEqual({ seated: true, gm: MORGAN.discordId })
    expect(await seated(db, deps.sql, RILEY)).toEqual({ seated: false, gm: MORGAN.discordId })
    // A player new here is seated under the account made for them.
    expect(await seat(RILEY, deps)).toMatchObject({ gameId })
    expect(await seat(RILEY, deps)).toMatchObject({ gameId })
    expect(await seated(db, deps.sql, RILEY)).toMatchObject({ seated: true })
    const riley = await SHARED.prepare(
      'select 1 as yes from memberships m join accounts a on a.account_id = m.discord_id where a.discord_id = ?1'
    )
      .bind(RILEY.discordId)
      .first()
    expect(riley).toEqual({ yes: 1 })
    await expect(seat({ ...RILEY, gm: 'a-morgan' }, deps)).rejects.toThrow('not the one Kith')
    // Asked again for the same table, Kith gets the same Game.
    const again = { ...RILEY, discordId: MORGAN.discordId, campaignName: 'The Hollow Crown' }
    expect(await provision(again, deps)).toMatchObject({ gameId })

    const bot = await answerBot(db, 'me', { discordId: MORGAN.discordId })
    expect(bot).toMatchObject({ ok: true, user: { userId: 'a-morgan' }, games: [{ gameId }] })
    const bind = { discordId: MORGAN.discordId, channelId: '900', game: gameId }
    expect(await answerBot(db, 'bindChannel', bind)).toMatchObject({ ok: true })
  })

  it('leaves nothing for a held room to write later', async () => {
    const code = await call(MORGAN, 'invites.reset', { gameId })
    await call({ accountId: 'a-sam', discordId: '555555555555555555' }, 'invites.redeem', { code })
    // Its line for the bound channel is still to go, a few seconds from now.
    const room = moveRooms()
    const lines = async () => (await room.dump('game', gameId)).tables.change_log
    expect(JSON.stringify(await lines())).toContain('joined the Campaign')
    expect(await room.hold('game', gameId)).toBe(0)
    const held = await lines()
    await new Promise(resolve => setTimeout(resolve, 3_500))
    expect(await lines()).toEqual(held)
  })

  it('a deleted account takes the room it had before the move with it', async () => {
    expect((await shelfOf(TAM.discordId)).length).toBe(0)
    const sol = await SHARED.prepare('select account_id from accounts where discord_id = ?1')
      .bind(SOL)
      .first<{ account_id: string }>()
    const who = await named(db, { accountId: sol?.account_id ?? '', discordId: SOL })
    expect((await shelfOf(SOL)).length).toBe(1)
    expect(await deleteRoomAccount(who, { db, game, account })).toBeNull()
    expect((await shelfOf(SOL)).length).toBe(0)
    expect((await shelfOf(who.person)).length).toBe(0)
    const left = await SHARED.prepare('select 1 from person_ids where old_id = ?1')
      .bind(SOL)
      .first()
    expect(left).toBeNull()
  })
})
