import { afterEach, describe, expect, it } from 'bun:test'
import { exports as workerExports } from 'cloudflare:workers'
import { FEEDBACK_REFUSAL, FEEDBACK_THANKS } from 'game-domain/feedback'
import type { KithBinding } from 'kithtown/client'
import type { GameActs } from '../botGateway'
import { answerBot as answer, BotGateway } from '../botGateway'
import type { BotRooms } from '../botSheets'
import { publishGame, signedIn, testDb } from '../shared/__tests__/d1'

/**
 * The bot's gateway answers from the shared database and the rooms, and null
 * (which the bot says as unavailable) where it cannot.
 */

/** A database with Rosa signed in with Discord and in one Game. */
async function filled() {
  const db = testDb()
  signedIn(db, { accountId: 'acct-rosa', discordId: 'd-rosa', name: 'rosa' })
  await publishGame(db, 'g-1', {
    name: 'Reclamation',
    mediatedBy: 'Rosa',
    members: [{ discordId: 'acct-rosa', mediator: true }]
  })
  return db
}

/** The gateway's answer, untyped: these tests read the wire body itself. */
const answerBot = (...args: Parameters<typeof answer>): Promise<unknown> => answer(...args)

const RECLAMATION = { gameId: 'g-1', name: 'Reclamation', mediator: true }

describe('answerBot', () => {
  it('answers nothing without the database', async () => {
    expect(await answerBot(undefined, 'me', { discordId: 'd-rosa' })).toBeNull()
  })

  it('answers me and games from the account and its memberships', async () => {
    const db = await filled()
    expect(await answerBot(db, 'me', { discordId: 'd-rosa' })).toEqual({
      ok: true,
      user: { userId: 'acct-rosa', displayName: 'rosa', avatarUrl: null },
      games: [RECLAMATION]
    })
    // The name she set herself, which her account room keeps, wins over Discord's.
    const named = {
      account: () => ({ profile: async () => ({ displayName: 'Rosa', avatarUrl: null }) })
    } as unknown as BotRooms
    expect(await answerBot(db, 'me', { discordId: 'd-rosa' }, named)).toMatchObject({
      user: { displayName: 'Rosa' }
    })
    expect(await answerBot(db, 'games', { discordId: 'd-rosa' })).toEqual({
      ok: true,
      games: [RECLAMATION]
    })
  })

  it('answers for a Discord attached to an account at Kith.town', async () => {
    const db = await filled()
    db.sqlite.run("update accounts set discord_id = null, central_id = 'kith:k-rosa'")
    const kith = (answer: () => Promise<Response>) => ({ fetch: answer }) as unknown as KithBinding
    const attachedTo = (account: string | null) => kith(async () => Response.json({ account }))
    const games = (on: KithBinding) =>
      answerBot(db, 'games', { discordId: 'd-rosa' }, undefined, undefined, on)
    expect(await games(attachedTo('k-rosa'))).toEqual({ ok: true, games: [RECLAMATION] })
    expect(await games(attachedTo(null))).toMatchObject({ reason: 'unlinked' })
    // Attached to somebody who has never been here.
    expect(await games(attachedTo('k-tam'))).toMatchObject({ reason: 'unlinked' })
    // While Kith.town is away nobody is told they have no account: the bot says to try again.
    await expect(games(kith(() => Promise.reject(new Error('away'))))).rejects.toThrow('away')
  })

  it('refuses a Discord user no account carries', async () => {
    const db = await filled()
    expect(await answerBot(db, 'games', { discordId: 'd-nobody' })).toMatchObject({
      ok: false,
      reason: 'unlinked'
    })
  })

  it('counts a command and its server', async () => {
    const db = await filled()
    expect(await answerBot(db, 'usage', { name: ' roll ', guildId: 'guild-1' })).toEqual({
      ok: true
    })
    expect(db.sqlite.query('select key, count from usage_counts').all()).toEqual([
      { key: 'bot:roll', count: 1 }
    ])
    expect(db.sqlite.query('select guild_id from bot_guilds').all()).toEqual([
      { guild_id: 'guild-1' }
    ])
  })

  it('takes feedback, and words a refusal', async () => {
    const db = await filled()
    const note = { discordId: 'd-rosa', kind: 'report', text: 'The Mule page lists no systems.' }
    expect(await answerBot(db, 'feedback', note)).toEqual({
      ok: true,
      accepted: true,
      message: FEEDBACK_THANKS
    })
    expect(await answerBot(db, 'feedback', { ...note, text: 'hm' })).toEqual({
      ok: true,
      accepted: false,
      message: FEEDBACK_REFUSAL.short
    })
    expect(db.sqlite.query('select sender, source from feedback').all()).toEqual([
      { sender: 'discord:d-rosa', source: 'bot' }
    ])
  })

  it('binds and unbinds a channel, naming the Campaign by id or by name', async () => {
    const db = await filled()
    const bind = { discordId: 'd-rosa', channelId: 'c-1', channelName: 'salvage-run' }
    expect(await answerBot(db, 'bindChannel', { ...bind, game: 'reclamation' })).toMatchObject({
      ok: true,
      binding: { channelId: 'c-1', gameId: 'g-1', gameName: 'Reclamation' }
    })
    expect(await answerBot(db, 'bindChannel', { ...bind, game: 'g-1' })).toMatchObject({ ok: true })
    expect(await answerBot(db, 'bindChannel', { ...bind, game: 'Nowhere' })).toMatchObject({
      reason: 'not-found'
    })
    expect(
      await answerBot(db, 'unbindChannel', { discordId: 'd-rosa', channelId: 'c-1' })
    ).toMatchObject({
      ok: true,
      unbound: { channelId: 'c-1' }
    })
    expect(await answerBot(db, 'bindChannel', { ...bind, discordId: 'd-nobody' })).toMatchObject({
      reason: 'unlinked'
    })
  })

  it('passes Manage Channels through to the binding rules', async () => {
    const db = await filled()
    signedIn(db, { accountId: 'acct-tam', discordId: 'd-tam', name: 'tam' })
    const bind = { discordId: 'd-rosa', channelId: 'c-1' }
    expect(await answerBot(db, 'bindChannel', { ...bind, manageChannels: false })).toMatchObject({
      reason: 'forbidden'
    })
    expect(await answerBot(db, 'bindChannel', { ...bind, manageChannels: true })).toMatchObject({
      ok: true
    })
    const unbind = { discordId: 'd-tam', channelId: 'c-1' }
    expect(await answerBot(db, 'unbindChannel', unbind)).toMatchObject({ reason: 'forbidden' })
    expect(await answerBot(db, 'unbindChannel', { ...unbind, manageChannels: true })).toMatchObject(
      { ok: true, unbound: { channelId: 'c-1' } }
    )
  })

  it('puts a public roll in a Campaign’s bound channel on that Campaign’s log, as its roller', async () => {
    const db = await filled()
    signedIn(db, { accountId: 'acct-sol', discordId: 'd-sol', name: 'sol' })
    await answerBot(db, 'bindChannel', { discordId: 'd-rosa', channelId: 'c-1', game: 'g-1' })
    const acts: unknown[] = []
    const rooms = {
      account: () => ({ profile: async () => null })
    } as unknown as BotRooms
    const log = ((gameId: string) => ({
      act: async (actor: string, name: string, args: unknown) => {
        acts.push({ gameId, actor, name, args })
        return { ok: true }
      }
    })) as unknown as GameActs
    const roll = { channelId: 'c-1', tableName: 'Core Mechanic', rolls: [14], outcome: 'Success' }
    expect(await answerBot(db, 'logRoll', { ...roll, discordId: 'd-rosa' }, rooms, log)).toEqual({
      ok: true,
      logged: true
    })
    expect(acts).toHaveLength(1)
    expect(acts[0]).toMatchObject({
      gameId: 'g-1',
      actor: 'acct-rosa',
      name: 'changeLog.appendChangeLog',
      args: {
        entries: [
          {
            entityType: 'game',
            field: 'roll',
            source: 'discord',
            after: {
              description: 'rosa · Core Mechanic · 14 · Success',
              result: { kind: 'core', roll: 14, outcome: 'Success' }
            }
          }
        ]
      }
    })
    // Somebody not in the Game, an unbound channel, a roll no die made: nothing is logged.
    const none = { ok: true, logged: false }
    expect(await answerBot(db, 'logRoll', { ...roll, discordId: 'd-sol' }, rooms, log)).toEqual(
      none
    )
    expect(
      await answerBot(db, 'logRoll', { ...roll, discordId: 'd-rosa', channelId: 'c-9' }, rooms, log)
    ).toEqual(none)
    expect(
      await answerBot(db, 'logRoll', { ...roll, discordId: 'd-rosa', rolls: [99] }, rooms, log)
    ).toEqual(none)
    expect(acts).toHaveLength(1)
  })

  describe('the Stop Sign from Discord', () => {
    /** Rosa mediates g-1 and plays in g-2 with Tam; Sol is in neither. */
    async function table() {
      const db = await filled()
      signedIn(db, { accountId: 'acct-tam', discordId: 'd-tam', name: 'tam' })
      signedIn(db, { accountId: 'acct-sol', discordId: 'd-sol', name: 'sol' })
      await publishGame(db, 'g-2', {
        name: 'Rust Coast',
        mediatedBy: 'Tam',
        members: [
          { discordId: 'acct-tam', mediator: true },
          { discordId: 'acct-rosa', mediator: false }
        ]
      })
      await answerBot(db, 'bindChannel', {
        discordId: 'd-tam',
        channelId: 'c-2',
        categoryId: '900',
        game: 'g-2'
      })
      const acts: string[] = []
      const sign = { shownAt: null as number | null }
      const rooms = { account: () => ({ profile: async () => null }) } as unknown as BotRooms
      const doors = ((gameId: string) => ({
        act: async (actor: string, name: string, args?: { shownAt: number }) => {
          if (name === 'safety.stopSign') {
            const stop = sign.shownAt === null ? null : { shownAt: sign.shownAt, mine: true }
            return { ok: true, value: { stop, mayLift: stop !== null } }
          }
          if (name === 'safety.liftStop' && args?.shownAt !== sign.shownAt) {
            return { ok: true, value: [] }
          }
          acts.push(`${gameId} ${actor} ${name}`)
          sign.shownAt = name === 'safety.showStop' ? 1000 : null
          return { ok: true, value: ['press'] }
        }
      })) as unknown as GameActs
      const ask = (op: 'showStop' | 'liftStop', args: Record<string, unknown>) =>
        answerBot(db, op, args, rooms, doors)
      return { db, ask, acts, sign }
    }

    it('shows it as whoever asked, in the channel’s Campaign or a thread’s', async () => {
      const { ask, acts } = await table()
      const up = { ok: true, stop: 'up', shownAt: 1000, mayLift: true }
      expect(
        await ask('showStop', { discordId: 'd-rosa', channelIds: ['thread', 'c-2'] })
      ).toMatchObject({ ...up, game: { gameId: 'g-2', name: 'Rust Coast', mediator: false } })
      // Anywhere in the category its Campaign holds.
      expect(
        await ask('showStop', { discordId: 'd-rosa', channelIds: ['c-3', '900'] })
      ).toMatchObject({
        game: { gameId: 'g-2' }
      })
      // Named, or their only one.
      const named = { discordId: 'd-rosa', channelIds: ['c-2'], game: 'reclamation' }
      expect(await ask('showStop', named)).toMatchObject({ ...up, game: { gameId: 'g-1' } })
      expect(await ask('showStop', { discordId: 'd-tam', channelIds: [] })).toMatchObject(up)
      expect(acts).toEqual([
        'g-2 acct-rosa safety.showStop',
        'g-2 acct-rosa safety.showStop',
        'g-1 acct-rosa safety.showStop',
        'g-2 acct-tam safety.showStop'
      ])
    })

    it('in a channel two Campaigns share, is for the one they are in, or asks', async () => {
      const { db, ask, acts } = await table()
      const bind = { channelId: 'c-2', categoryId: '900' }
      await answerBot(db, 'bindChannel', { ...bind, discordId: 'd-rosa', game: 'g-1' })
      for (const channelIds of [['c-2'], ['c-3', '900']]) {
        expect(await ask('showStop', { discordId: 'd-rosa', channelIds })).toMatchObject({
          stop: 'pick',
          games: [{ gameId: 'g-1' }, { gameId: 'g-2' }]
        })
      }
      expect(acts).toEqual([])
      expect(await ask('showStop', { discordId: 'd-tam', channelIds: ['c-2'] })).toMatchObject({
        stop: 'up',
        game: { gameId: 'g-2' }
      })
      // What `/su unbind` offers there: a moderator any of them, anybody else their own.
      const offered = async (discordId: string, manageChannels: boolean) =>
        (
          (await answerBot(db, 'games', { discordId, channelId: 'c-2', manageChannels })) as {
            games: { gameId: string }[]
          }
        ).games.map(one => one.gameId)
      expect(await offered('d-tam', true)).toEqual(['g-1', 'g-2'])
      expect(await offered('d-tam', false)).not.toContain('g-1')
      const roll = { channelId: 'c-2', tableName: 'Core Mechanic', rolls: [14] }
      expect(await ask('liftStop', { discordId: 'd-tam', gameId: 'g-2', shownAt: 1000 })).toEqual({
        ok: true,
        stop: 'down'
      })
      acts.length = 0
      // A roll too: Tam's one, and Rosa's once picked.
      const rooms = { account: () => ({ profile: async () => null }) } as unknown as BotRooms
      const doors = ((gameId: string) => ({
        act: async () => {
          acts.push(gameId)
          return { ok: true }
        }
      })) as unknown as GameActs
      const log = (args: object) => answerBot(db, 'logRoll', { ...roll, ...args }, rooms, doors)
      expect(await log({ discordId: 'd-rosa' })).toMatchObject({
        logged: false,
        pick: [{ gameId: 'g-1' }, { gameId: 'g-2' }]
      })
      expect(acts).toEqual([])
      expect(await log({ discordId: 'd-rosa', game: 'g-1' })).toMatchObject({ logged: true })
      expect(await log({ discordId: 'd-tam' })).toMatchObject({ logged: true })
      expect(await log({ discordId: 'd-tam', game: 'g-1' })).toMatchObject({ logged: false })
      expect(acts).toEqual(['g-1', 'g-2'])
    })

    it('asks which, and never pauses a Campaign by a guess or a stranger’s', async () => {
      const { ask, acts } = await table()
      expect(await ask('showStop', { discordId: 'd-rosa', channelIds: ['c-9'] })).toMatchObject({
        stop: 'pick',
        games: [{ gameId: 'g-1' }, { gameId: 'g-2' }]
      })
      // Nor their only one from a thread, whose category Discord doesn't say.
      const thread = { discordId: 'd-tam', channelIds: ['thread', 'c-3'], inThread: true }
      expect(await ask('showStop', thread)).toMatchObject({ stop: 'pick' })
      const stranger = { discordId: 'd-sol', channelIds: ['c-2'] }
      expect(await ask('showStop', stranger)).toMatchObject({ reason: 'not-found' })
      expect(await ask('showStop', { ...stranger, game: 'g-2' })).toMatchObject({
        reason: 'not-found'
      })
      expect(await ask('showStop', { ...stranger, discordId: 'd-nobody' })).toMatchObject({
        reason: 'unlinked'
      })
      expect(
        await ask('liftStop', { discordId: 'd-sol', gameId: 'g-2', shownAt: 1000 })
      ).toMatchObject({ reason: 'not-found' })
      expect(acts).toEqual([])
    })

    it('asks where two Campaigns have the name typed', async () => {
      const { db, ask, acts } = await table()
      db.sqlite.run("update games set name = 'Reclamation'")
      const typed = { discordId: 'd-rosa', channelIds: [], game: 'reclamation' }
      expect(await ask('showStop', typed)).toMatchObject({ stop: 'pick' })
      expect(acts).toEqual([])
      expect(await ask('showStop', { ...typed, game: 'g-2' })).toMatchObject({ stop: 'up' })
    })

    it('lifts the pause they saw, never a newer one', async () => {
      const { ask, acts, sign } = await table()
      sign.shownAt = 2000
      const lift = { discordId: 'd-tam', gameId: 'g-2' }
      expect(await ask('liftStop', { ...lift, shownAt: 1000 })).toEqual({ ok: true, stop: 'over' })
      expect(acts).toEqual([])
      expect(await ask('liftStop', { ...lift, shownAt: 2000 })).toEqual({ ok: true, stop: 'down' })
      expect(acts).toEqual(['g-2 acct-tam safety.liftStop'])
    })
  })

  it('cannot answer the rooms’ ops without the rooms', async () => {
    const db = await filled()
    for (const op of ['sheet', 'mine', 'logRoll', 'showStop', 'liftStop'] as const) {
      expect(await answerBot(db, op, { discordId: 'd-rosa' })).toBeNull()
    }
  })

  it('cannot answer the rooms’ ops when a room cannot answer', async () => {
    const db = await filled()
    const cannot = () => ({
      unitsFor: async () => {
        throw new TypeError('unitsFor is not a function')
      },
      unit: async () => {
        throw new TypeError('unit is not a function')
      }
    })
    const rooms = { account: () => ({ ...cannot(), profile: async () => null }), game: cannot }
    const args = { discordId: 'd-rosa', table: 'pilots', entityId: 'p-1' }
    for (const op of ['sheet', 'mine'] as const) {
      expect(await answerBot(db, op, args, rooms)).toBeNull()
    }
  })
})

describe('the gateway the bot’s binding names', () => {
  const namespaces = workerExports as Record<string, unknown>

  afterEach(() => {
    delete namespaces.AccountRoom
    delete namespaces.GameRoom
  })

  it('answers over this Worker’s own rooms, each reached by name', async () => {
    const db = await filled()
    const reached: string[] = []
    namespaces.AccountRoom = {
      getByName: (person: string) => {
        reached.push(`account:${person}`)
        return { profile: async () => ({ displayName: 'Rosa', avatarUrl: null }) }
      }
    }
    namespaces.GameRoom = { getByName: (gameId: string) => reached.push(`game:${gameId}`) }
    const gateway = new BotGateway({} as never, { SHARED: db } as never)
    expect(await gateway.answer('me', { discordId: 'd-rosa' })).toMatchObject({
      ok: true,
      user: { displayName: 'Rosa' }
    })
    expect(reached).toEqual(['account:acct-rosa'])
  })

  it('answers nothing when the Worker has no shared database', async () => {
    const gateway = new BotGateway({} as never, {} as never)
    expect(await gateway.answer('me', { discordId: 'd-rosa' })).toBeNull()
  })
})
