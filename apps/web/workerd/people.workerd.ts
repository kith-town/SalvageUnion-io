import type { D1Migration } from 'cloudflare:test'
import { applyD1Migrations } from 'cloudflare:test'
import { env } from 'cloudflare:workers'
import { d1Sql } from 'kithtown/worker/d1'
import { beforeAll, describe, expect, it } from 'vitest'
import { pilotFixture } from '../src/components/__tests__/fixtures'
import { answerBot } from '../src/worker/botGateway'
import type { GameRoomStub } from '../src/worker/roomStubs'
import { accountRooms, rooms } from '../src/worker/roomStubs'
import { deleteRoomAccount } from '../src/worker/shared/accountDeletion'
import type { ArchiveBucket } from '../src/worker/shared/backups'
import { backupKey, MOVE_RUN } from '../src/worker/shared/backups'
import type { SharedDb } from '../src/worker/shared/db'
import type { CallDeps } from '../src/worker/shared/gameCalls'
import { gameCall } from '../src/worker/shared/gameCalls'
import { provision, seat, seated } from '../src/worker/shared/kithSite'
import { runOldRooms } from '../src/worker/shared/oldRooms'
import { named } from '../src/worker/shared/people'

/** People by their account ids over real rooms, and the rooms from before that cleared. */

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
const SOL = { accountId: 'a-sol', discordId: '333333333333333333' }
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

/** One call as the Worker makes it. */
async function call<T = unknown>(who: Who, name: string, args: object): Promise<T> {
  const answer = await gameCall(name, args, named(who), deps)
  if (answer === null || !answer.ok) throw new Error(JSON.stringify(answer))
  return answer.value as T
}

const pilot = (id: string) =>
  pilotFixture({ id, name: id, callsign: id, classRef: 'salvager' }) as never

/** One pilot into `room`'s Shelf, `owner`'s. */
async function shelve(room: string, owner: string, id: string): Promise<void> {
  const home = account(room) as unknown as { accept(...args: unknown[]): Promise<void> }
  await home.accept(
    {
      leaseId: `seed-${room}`,
      from: { kind: 'game', gameId: 'g-old' },
      unit: {
        id,
        kind: 'pilot',
        ownerId: owner,
        body: pilot(id),
        headSeq: 0,
        fieldSeqs: {},
        publicRead: true
      },
      ops: [],
      links: [],
      seat: null
    },
    owner,
    1
  )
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
    ).bind(`kith:${TAM.discordId.slice(8)}`),
    SHARED.prepare(
      "insert into accounts (account_id, discord_id, name, created_at, updated_at) values ('a-sol', ?1, 'Sol', 1, 1)"
    ).bind(SOL.discordId),
    SHARED.prepare('insert into person_ids (old_id, person_id) values (?1, ?2)').bind(
      SOL.discordId,
      SOL.accountId
    )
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
  await game(gameId).act(TAM.accountId, 'createUnit', {
    id: 'p-tam',
    kind: 'pilot',
    body: pilot('p-tam')
  })
})

describe('people named by their account id', () => {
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
})

describe('the rooms from before', () => {
  const asked = async (run: 'check' | 'clear') => {
    await SHARED.prepare('update person_move set moved = 1, run = ?1').bind(run).run()
    return runOldRooms({ db, archive: ARCHIVE, rooms: accountRooms() })
  }

  it('are checked against the move’s backup, then emptied, the room now read untouched', async () => {
    await shelve(SOL.discordId, SOL.discordId, 'p-sol')
    await shelve(SOL.accountId, SOL.accountId, 'p-sol')
    const refused = await asked('clear')
    expect(refused?.problems).toEqual(['a-sol: has no backup from the move'])
    expect(await shelfOf(SOL.discordId)).toEqual(['p-sol'])

    const dump = await accountRooms().dump(SOL.discordId)
    await ARCHIVE.put(backupKey(MOVE_RUN, 'account', SOL.discordId), JSON.stringify(dump), {
      httpMetadata: { contentType: 'application/json' }
    })
    expect(await asked('check')).toMatchObject({ ok: true, counts: { matched: 1, cleared: 0 } })
    expect(await shelfOf(SOL.discordId)).toEqual(['p-sol'])
    expect(await asked('clear')).toMatchObject({ ok: true, counts: { matched: 1, cleared: 1 } })
    expect(await shelfOf(SOL.discordId)).toEqual([])
    expect(await shelfOf(SOL.accountId)).toEqual(['p-sol'])
    expect(await asked('clear')).toMatchObject({ ok: true, counts: { alreadyEmpty: 1 } })
  })

  it('go with a deleted account', async () => {
    const ash = { accountId: 'a-ash', discordId: '666666666666666666' }
    await SHARED.batch([
      SHARED.prepare(
        "insert into accounts (account_id, discord_id, name, created_at, updated_at) values ('a-ash', ?1, 'Ash', 1, 1)"
      ).bind(ash.discordId),
      SHARED.prepare("insert into person_ids (old_id, person_id) values (?1, 'a-ash')").bind(
        ash.discordId
      )
    ])
    await shelve(ash.discordId, ash.discordId, 'p-ash')
    expect(await deleteRoomAccount(named(ash), { db, game, account })).toBeNull()
    expect(await shelfOf(ash.discordId)).toEqual([])
    const left = await SHARED.prepare("select 1 from person_ids where person_id = 'a-ash'").first()
    expect(left).toBeNull()
  })
})
