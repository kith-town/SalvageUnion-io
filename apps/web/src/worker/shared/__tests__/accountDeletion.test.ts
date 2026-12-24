import { beforeEach, describe, expect, test } from 'bun:test'
import { fakeKith } from 'kithtown/client/testing'
import { pilotFixture } from '../../../components/__tests__/fixtures'
import { RoomRefusal } from '../../../rooms/refusal'
import type { AccountDeletionDeps } from '../accountDeletion'
import { deleteRoomAccount } from '../accountDeletion'
import { testDb } from './d1'

/**
 * Account deletion over the shared database in memory and room stand-ins:
 * every Game forgets the player, their room is wiped, their rows go and
 * everyone else's stay.
 */

const WHO = { accountId: 'u-1', discordId: 'd-1', person: 'd-1' }
/** Somebody Kith.town can know: a Discord id. */
const PERSON = {
  accountId: 'u-3',
  discordId: '111111111111111111',
  person: '111111111111111111'
}
let db: ReturnType<typeof testDb>
let calls: string[]
/** The Games the player's account room noted. */
let noted: string[]

function seed() {
  db.sqlite.exec(`
    insert into games (game_id, name, mediated_by, updated_at) values ('g-shared', 'Tenacity', null, 1), ('g-alone', 'Solo run', null, 1);
    insert into memberships (game_id, discord_id, mediator, organizer) values
      ('g-shared', 'd-1', 0, 1), ('g-shared', 'd-2', 0, 0), ('g-alone', 'd-1', 1, 1);
    insert into channel_bindings (channel_id, game_id, bound_by, channel_name, bound_at) values
      ('c-solo', null, 'd-1', 'mine', 1), ('c-shared', 'g-shared', 'd-1', 'crew', 1),
      ('c-alone', 'g-alone', 'd-1', 'empty', 1), ('c-other', null, 'd-2', 'theirs', 1);
    insert into homebrew_patterns (app_id, owner_id, chassis_ref, name, body, made_by, shared_at) values
      ('pat-1', 'd-1', null, 'Mine', '{}', 'Rosa', 1), ('pat-2', 'd-2', null, 'Theirs', '{}', 'Ana', 1);
    insert into homebrew_reports (app_id, reporter_id, reason, at) values
      ('pat-1', 'd-9', 'rude', 1), ('pat-2', 'd-1', 'rude', 1), ('pat-2', 'd-9', 'rude', 1);
    insert into homebrew_moderation (app_id, hidden, hidden_at) values ('pat-1', 1, 1), ('pat-2', 1, 1);
    insert into crew_patterns (app_id, owner_id, game_id, body, made_by, shared_at) values
      ('pat-1', 'd-1', 'g-shared', '{}', 'Rosa', 1), ('pat-2', 'd-2', 'g-shared', '{}', 'Ana', 1);
    insert into public_sheets (kind, app_id, owner_id, page, preview, created_at, updated_at, room) values
      ('pilot', 'p-1', 'd-1', '{}', '{}', 1, 1, 'game:g-shared'),
      ('pattern', 'pat-1', null, '{}', '{}', 1, 1, 'account:d-1'),
      ('pilot', 'p-2', 'd-2', '{}', '{}', 1, 1, 'game:g-shared');
    insert into account_totals (discord_id, updated_at) values ('d-1', 1), ('d-2', 1);
    insert into feedback (sender, source, kind, created_at) values
      ('discord:d-1', 'site', 'bug', 1), ('user:u-1', 'site', 'bug', 1), ('discord:d-2', 'site', 'bug', 1);
  `)
}

function deps(overrides: Partial<AccountDeletionDeps> = {}): AccountDeletionDeps {
  return {
    db,
    bot: undefined,
    kith: undefined,
    newId: () => crypto.randomUUID(),
    game: ((gameId: string) => ({
      tellKith: async () => true,
      forget: async (userId: string) => {
        calls.push(`forget ${gameId} ${userId}`)
      },
      // The last member out: the Game's publish drops its row.
      republish: async () => {
        calls.push(`republish ${gameId}`)
        if (gameId === 'g-alone') db.sqlite.run("delete from games where game_id = 'g-alone'")
        return { sheets: 0, homebrew: 0 }
      },
      act: async (actor: string) => ({
        ok: true,
        value: [
          {
            kind: 'pilot',
            ownerId: actor,
            body: pilotFixture({ id: 'p-9', name: `In ${gameId}` })
          },
          { kind: 'pilot', ownerId: 'd-2', body: pilotFixture({ id: 'p-9', name: 'Theirs' }) }
        ]
      })
    })) as never,
    account: ((discordId: string) => ({
      gameIds: async () => noted,
      exportFor: async () => ({ pilots: [pilotFixture({ id: 'p-9', name: 'Shelved' })] }),
      forget: async (actor: string) => {
        calls.push(`wipe ${discordId} as ${actor}`)
      }
    })) as never,
    ...overrides
  }
}

const left = (sql: string) => db.sqlite.query(sql).all()

beforeEach(() => {
  db = testDb()
  calls = []
  noted = ['g-shared']
  seed()
})

describe('deleteRoomAccount', () => {
  test('every Campaign forgets them, their room is wiped, and only their rows go', async () => {
    expect(await deleteRoomAccount(WHO, deps())).toBeNull()
    expect(calls.toSorted()).toEqual([
      'forget g-alone d-1',
      'forget g-shared d-1',
      'republish g-alone',
      'republish g-shared',
      'wipe d-1 as d-1'
    ])
    // A Game's channel stays with the Game, unless the Game ended.
    expect(left('select channel_id from channel_bindings order by channel_id')).toEqual([
      { channel_id: 'c-other' },
      { channel_id: 'c-shared' }
    ])
    expect(left('select app_id from homebrew_patterns')).toEqual([{ app_id: 'pat-2' }])
    expect(left('select app_id, reporter_id from homebrew_reports')).toEqual([
      { app_id: 'pat-2', reporter_id: 'd-9' }
    ])
    expect(left('select app_id from homebrew_moderation')).toEqual([{ app_id: 'pat-2' }])
    expect(left('select app_id from crew_patterns')).toEqual([{ app_id: 'pat-2' }])
    expect(left('select app_id from public_sheets')).toEqual([{ app_id: 'p-2' }])
    expect(left('select game_id, discord_id from memberships')).toEqual([
      { game_id: 'g-shared', discord_id: 'd-2' }
    ])
    expect(left('select discord_id from account_totals')).toEqual([{ discord_id: 'd-2' }])
    expect(left('select sender from feedback')).toEqual([{ sender: 'discord:d-2' }])
  })

  test('a Campaign only their account room noted forgets them too', async () => {
    // The publish that would have filed the membership never landed.
    db.sqlite.run("delete from memberships where game_id = 'g-shared' and discord_id = 'd-1'")
    expect(await deleteRoomAccount(WHO, deps())).toBeNull()
    expect(calls).toContain('forget g-shared d-1')
    expect(calls.filter(c => c === 'forget g-shared d-1')).toHaveLength(1)
  })

  test('a second run finds nothing left and still answers null', async () => {
    await deleteRoomAccount(WHO, deps())
    calls = []
    noted = []
    expect(await deleteRoomAccount(WHO, deps())).toBeNull()
    expect(calls).toEqual(['wipe d-1 as d-1'])
  })

  test('their pilots come off their Kith.town seats, before and after they go', async () => {
    const kith = fakeKith()
    expect(await deleteRoomAccount(PERSON, deps({ kith: kith.binding }))).toBeNull()
    const asked = {
      viewer: PERSON.discordId,
      body: { names: expect.arrayContaining(['Shelved', 'In g-shared']) }
    }
    expect(kith.state.forgotten).toMatchObject([asked, asked])
    expect(JSON.stringify(kith.state.forgotten)).not.toContain('Theirs')
  })

  test('nothing goes while Kith.town is away, and the answer says why', async () => {
    const kith = fakeKith()
    kith.state.up = false
    const refused = await deleteRoomAccount(PERSON, deps({ kith: kith.binding }))
    expect(refused?.status).toBe(409)
    expect(await refused?.json()).toEqual({
      errorMessage: expect.stringContaining('Nothing was deleted')
    })
    expect(calls).toEqual([])
  })

  test('after the move to account ids, the names from before it go too', async () => {
    db.sqlite.run("insert into person_ids values ('d-1', 'u-1'), ('d-2', 'u-2')")
    for (const table of ['memberships', 'account_totals', 'kith_provisions', 'kith_seat_asks'])
      db.sqlite.run(`update ${table} set discord_id = 'u-1' where discord_id = 'd-1'`)
    expect(await deleteRoomAccount({ ...WHO, person: 'u-1' }, deps())).toBeNull()
    expect(calls).toContain('forget g-shared u-1')
    expect(calls.at(-1)).toBe('wipe u-1 as u-1')
    expect(left('select * from person_ids')).toEqual([{ old_id: 'd-2', person_id: 'u-2' }])
    expect(left("select 1 from memberships where discord_id = 'u-1'")).toEqual([])
    // Feedback is kept by the name Discord gives them, whatever the rooms call them.
    expect(left("select 1 from feedback where sender = 'discord:d-1'")).toEqual([])
  })

  test("a room's refusal answers 409 with its words; anything else, without them", async () => {
    const refusing = (error: Error) =>
      deps({
        account: (() => ({
          gameIds: async () => [],
          exportFor: async () => null,
          forget: async () => {
            throw error
          }
        })) as never
      })
    const refused = await deleteRoomAccount(WHO, refusing(new RoomRefusal('Not yours')))
    expect(refused?.status).toBe(409)
    expect(await refused?.json()).toEqual({ errorMessage: 'Not yours' })
    const broken = await deleteRoomAccount(WHO, refusing(new Error('storage on fire')))
    expect(await broken?.json()).toEqual({ errorMessage: 'unreachable' })
    // Nothing of theirs left the shared database before the room did.
    expect(left("select count(*) as n from homebrew_patterns where owner_id = 'd-1'")).toEqual([
      { n: 1 }
    ])
  })
})
