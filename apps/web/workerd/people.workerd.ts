import type { D1Migration } from 'cloudflare:test'
import { applyD1Migrations } from 'cloudflare:test'
import { env } from 'cloudflare:workers'
import { beforeAll, describe, expect, it } from 'vitest'
import { pilotFixture } from '../src/components/__tests__/fixtures'
import { answerBot } from '../src/worker/botGateway'
import type { GameRoomStub } from '../src/worker/roomStubs'
import { rooms } from '../src/worker/roomStubs'
import type { SharedDb } from '../src/worker/shared/db'
import type { CallDeps } from '../src/worker/shared/gameCalls'
import { gameCall } from '../src/worker/shared/gameCalls'
import { kithOf } from '../src/worker/shared/kithGames'
import { named } from '../src/worker/shared/people'

/** People by their account ids over real rooms. */

const { SHARED, TEST_MIGRATIONS } = env as unknown as {
  SHARED: D1Database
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
const RILEY = { accountId: 'a-riley', discordId: '444444444444444444' }
/** The table Kith makes a Game here for. */
const TABLE = {
  gm: { person: 'k-morgan', discordId: MORGAN.discordId, name: 'Morgan', avatarUrl: null },
  kithCampaignId: 'hollow-crown',
  name: 'The Hollow Crown'
}

const deps: CallDeps = {
  db,
  game,
  account: account as never,
  bot: undefined,
  newId: () => crypto.randomUUID()
}
const kith = kithOf(deps)
const calls = kith.calls({ caller: 'kith' }, 'https://salvageunion.io/account/')
/** Kith asks for the table's Game here. */
async function made(): Promise<string> {
  const answer = await calls.link(TABLE)
  if (!answer.ok) throw new Error(answer.refusal)
  return answer.siteCampaignId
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
  gameId = await made()
  // Linked, so its players come from Kith.town.
  await calls.campaign({
    link: 'l-1',
    number: 1,
    campaignId: TABLE.kithCampaignId,
    siteCampaignId: gameId,
    name: TABLE.name,
    state: 'running',
    shown: true,
    gm: { person: 'k-morgan', discordId: MORGAN.discordId, name: 'Morgan', avatarUrl: null },
    players: [
      { person: 'k-tam', accountId: TAM.discordId.slice(8), name: 'Tam', avatarUrl: null },
      { person: 'k-riley', discordId: RILEY.discordId, name: 'Riley', avatarUrl: null }
    ],
    invite: null,
    channel: null
  })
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
    // Home from the Game to the Builder their account id names.
    await call(TAM, 'entities.move', { kind: 'pilot', appId: 'p-tam', gameId: null })
    expect(await shelfOf('a-tam')).toEqual(['p-tam'])
  })

  it('answers Kith.town and the bot by the names they know', async () => {
    // A player new here waits, and comes in under their account with their first sign-in.
    expect(await call(TAM, 'games.waiting', { gameId })).toEqual([
      { person: 'k-riley', name: 'Riley' }
    ])
    await SHARED.prepare(
      "insert into accounts (account_id, discord_id, name, created_at, updated_at) values ('a-riley', ?1, 'Riley', 1, 1)"
    )
      .bind(RILEY.discordId)
      .run()
    await kith.comeIn(RILEY.accountId)
    expect(await call(RILEY, 'games.listMine', {})).toMatchObject([
      { _id: gameId, mediator: false }
    ])
    // Asked again for the same table, Kith gets the same Game.
    expect(await made()).toBe(gameId)

    const bot = await answerBot(db, 'me', { discordId: MORGAN.discordId })
    expect(bot).toMatchObject({ ok: true, user: { userId: 'a-morgan' }, games: [{ gameId }] })
    const bind = { discordId: MORGAN.discordId, channelId: '900', game: gameId }
    expect(await answerBot(db, 'bindChannel', bind)).toMatchObject({ ok: true })
  })
})
