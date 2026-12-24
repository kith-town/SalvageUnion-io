import { describe, expect, test } from 'bun:test'
import { BOT_RELAY_POST_ROLL_PATH } from 'game-domain/botWire'
import { relayUrl } from 'kithtown/bot/relay'
import { fakeKith as kithAnswering } from 'kithtown/client/testing'
import { accountIdOf } from 'kithtown/worker/auth'
import { d1Sql } from 'kithtown/worker/d1'
import { pilotFixture } from '../../../components/__tests__/fixtures'
import type { GameRoomStub } from '../../roomStubs'
import type { CallDeps } from '../gameCalls'
import { gameCall } from '../gameCalls'
import { invitePreview, memberAccountNames } from '../games'
import { setUpAfter } from '../kith'
import { unseat } from '../kithLeaves'
import { gameFor, noteKithRemoval } from '../kithSeats'
import { adopt, ProvisionRefusal, provision, seat, seated } from '../kithSite'
import { START_REFUSALS } from '../kithStart'
import { act } from '../unitHomes'
import { publish, signedIn } from './d1'
import { KITH_BOT, ORG, PLAYER, world } from './gameWorld'

/**
 * The Games calls over real Game room logic and the shared database in
 * memory: each room a `GameRoomLogic`, its shared rows written as the
 * Durable Object's publisher writes them.
 */

describe('the Campaigns calls', () => {
  test('games.liveSessions names the caller’s Campaigns with a session running, and no others (r2 I1)', async () => {
    const { call, game } = world()
    const quiet = (await call('games.create', { name: 'Quiet' })) as string
    const live = (await call('games.create', { name: 'Rust Choir' })) as string
    expect(await call('games.liveSessions', {})).toEqual([])
    await game(live).act(ORG.discordId, 'session.start', {} as never)
    // Its creator is its Mediator: their door is Mediate.
    expect(await call('games.liveSessions', {})).toEqual([
      { gameId: live, name: 'Rust Choir', startedAt: expect.any(Number), mediator: true }
    ])
    // Somebody who is in neither Game hears of none.
    expect(await call('games.liveSessions', {}, PLAYER)).toEqual([])
    // Whose door it is (r3 H3): a player's one pilot there is their seat; a Mediator's is Mediate.
    const code = (await call('invites.link', { gameId: live })) as string
    await call('invites.redeem', { code }, PLAYER)
    await game(live).act(PLAYER.discordId, 'createUnit', {
      id: 'p1',
      kind: 'pilot',
      body: pilotFixture({ id: 'p1', name: 'Brick' })
    } as never)
    expect(await call('games.liveSessions', {}, PLAYER)).toEqual([
      { gameId: live, name: 'Rust Choir', startedAt: expect.any(Number), pilotId: 'p1' }
    ])
    expect(quiet).not.toBe(live)
  })

  test('a room that fails its first call is asked again, so one Campaign never costs the list', async () => {
    const { call, deps, game } = world()
    const gameId = (await call('games.create', { name: 'Tenacity' })) as string
    let failing = 1
    const flaky = {
      act: async (...args: Parameters<ReturnType<typeof game>['act']>) => {
        if (failing-- > 0) throw new Error('Internal error in Durable Object storage')
        return game(gameId).act(...args)
      }
    }
    const answer = () =>
      gameCall('games.listMine', {}, ORG, { ...deps, game: () => flaky as never })
    expect(await answer()).toMatchObject({ ok: true, value: [{ _id: gameId }] })
    failing = 2
    await expect(answer()).rejects.toThrow('Internal error')
  })

  test('a new Campaign is listed, its invite joins a player, and its roster names them', async () => {
    const { call, deps, game } = world()
    const gameId = (await call('games.create', { name: ' Tenacity ' })) as string
    expect(await call('games.listMine', {})).toEqual([
      expect.objectContaining({ _id: gameId, name: 'Tenacity', memberCount: 1 })
    ])
    const code = (await call('invites.link', { gameId })) as string
    expect(await invitePreview(deps.db, code.toLowerCase())).toEqual({
      gameName: 'Tenacity',
      mediatedBy: 'Org'
    })
    expect(await call('invites.redeem', { code }, PLAYER)).toEqual({ kind: 'joined', gameId })
    expect(await call('games.listMine', {}, PLAYER)).toEqual([
      expect.objectContaining({ _id: gameId })
    ])
    const members = await game(gameId).act(ORG.person, 'members', undefined as never)
    if (!members.ok) throw new Error(members.refusal)
    expect(members.value.map(m => [m.userId, m.displayName])).toEqual([
      [ORG.person, 'Org'],
      [PLAYER.person, 'Rosa']
    ])
    // Handed over: the player keeps the Game now, and its creator plays on.
    await call('games.setMediator', { gameId, userId: PLAYER.person, mediator: true })
    expect(await call('games.get', { gameId }, PLAYER)).toMatchObject({ mediator: true })
    const reset = await gameCall('invites.reset', { gameId }, ORG, deps)
    expect(reset).toEqual({ ok: false, refusal: 'Only the Mediator can do that' })
  })

  test('the Mediator renames and describes a Campaign; its invite then says so (MD-12)', async () => {
    const { call, deps } = world()
    const gameId = (await call('games.create', { name: 'Tenacity' })) as string
    const code = (await call('invites.link', { gameId })) as string
    await call('invites.redeem', { code }, PLAYER)
    await call('games.update', { gameId, name: 'Rust Coast', description: 'A long haul north.' })
    expect(await call('games.get', { gameId }, PLAYER)).toMatchObject({
      name: 'Rust Coast',
      description: 'A long haul north.'
    })
    expect(await invitePreview(deps.db, code)).toEqual({
      gameName: 'Rust Coast',
      mediatedBy: 'Org',
      description: 'A long haul north.'
    })
    expect(await gameCall('games.update', { gameId, name: 'Mine' }, PLAYER, deps)).toEqual({
      ok: false,
      refusal: 'Only the Mediator can do that'
    })
  })

  test('the plan is kept for the table runner and refused to a player (MD-14)', async () => {
    const { call, deps } = world()
    const gameId = (await call('games.create', { name: 'Tenacity' })) as string
    const code = (await call('invites.link', { gameId })) as string
    await call('invites.redeem', { code }, PLAYER)
    const plan = {
      schemaVersion: 1,
      notes: 'Glass Wastes',
      sessions: [{ id: 's1', date: '2026-12-01', note: 'Ambush' }]
    }
    await call('plan.set', { gameId, plan })
    expect(await call('plan.get', { gameId })).toEqual(plan)
    expect((await gameCall('plan.get', { gameId }, PLAYER, deps))?.ok).toBe(false)
    // A member who never ran the table has no notes of their own to read back (MD4-17).
    expect(await gameCall('plan.mine', { gameId }, PLAYER, deps)).toEqual({ ok: true, value: null })
    expect(await call('plan.mine', { gameId })).toEqual({
      notes: 'Glass Wastes',
      sessions: [{ date: '2026-12-01', note: 'Ambush' }]
    })
    // A save made over another plan than the one kept is answered with that one.
    expect(await call('plan.set', { gameId, plan: { ...plan, notes: 'Late' }, was: [1] })).toEqual(
      plan
    )
    // What is not a plan is refused before it reaches the room.
    expect(await gameCall('plan.set', { gameId, plan: { notes: 1 } }, ORG, deps)).toEqual({
      ok: false,
      refusal: 'Not what that call takes'
    })
  })

  test('a Campaign’s creator is its Mediator, its GM, as the Campaign starts', async () => {
    const { call } = world()
    const mine = (await call('games.create', { name: 'Tenacity' })) as string
    expect(await call('games.get', { gameId: mine })).toMatchObject({
      mediator: true,
      tableRunner: true
    })
  })

  test('a roster’s names are read from each account, never from the Campaign', async () => {
    const { call, db } = world()
    const gameId = (await call('games.create', { name: 'Eldridge' })) as string
    await call(
      'invites.redeem',
      { code: (await call('invites.link', { gameId })) as string },
      PLAYER
    )
    // A profile name outranks Discord's; Discord's is read as it is now.
    expect(await call('games.names', { gameId }, PLAYER)).toEqual({
      [ORG.person]: 'Org',
      [PLAYER.person]: 'Rosa'
    })
    await db
      .prepare(`update accounts set name = 'Rosa B' where discord_id = '${PLAYER.discordId}'`)
      .run()
    expect(await call('games.names', { gameId })).toEqual({
      [ORG.person]: 'Org',
      [PLAYER.person]: 'Rosa B'
    })
    // Someone outside the Game reads nothing.
    const outsider = { discordId: 'd-out', person: 'd-out', accountId: 'a-out' }
    expect(await call('games.names', { gameId }, outsider)).toEqual({})
  })

  test('each account room notes the Campaigns its player starts or joins, and not a refused start', async () => {
    const { call, deps, notesOf } = world()
    const gameId = (await call('games.create', { name: 'Tenacity' })) as string
    const fromTemplate = (await call('templates.createGame', {
      templateId: 'starter-set'
    })) as string
    await call('invites.redeem', { code: await call('invites.link', { gameId }) }, PLAYER)
    expect(await gameCall('games.create', { name: ' ' }, ORG, deps)).toMatchObject({ ok: false })
    expect([...notesOf(ORG.discordId)]).toEqual([gameId, fromTemplate])
    expect([...notesOf(PLAYER.discordId)]).toEqual([gameId])
  })

  test('a Campaign from the Starter Set lists its crew unassigned, aboard its crawler', async () => {
    const w = world()
    const templates = (await w.call('templates.list', {}, null)) as { id: string }[]
    const gameId = (await w.call('templates.createGame', {
      templateId: templates[0]?.id
    })) as string
    const listed = await listing(w, gameId)
    expect(listed.pilots).toHaveLength(6)
    expect(listed.pilots.every(p => p.ownerId === null)).toBe(true)
    expect(listed.primaryCrawlerId).toBe(listed.crawlers[0]?._id as string)
    expect(listed.softLinks.filter(l => l.type === 'pilot-to-crawler')).toHaveLength(6)
    expect(await listing(w, gameId, PLAYER.discordId)).toMatchObject({ pilots: [] })
  })

  test('signed out, only the preview and the templates answer; an unknown call is none', async () => {
    const { deps } = world()
    expect(await gameCall('games.listMine', {}, null, deps)).toEqual({
      ok: false,
      refusal: 'Sign in first'
    })
    expect(await gameCall('games.nope', {}, ORG, deps)).toBeNull()
    expect(await gameCall('invites.redeem', { code: 'NOPE' }, ORG, deps)).toEqual({
      ok: false,
      refusal: 'That invite link is not valid'
    })
  })

  test('args a call does not take are refused before any room hears them', async () => {
    const { deps } = world()
    const refused = { ok: false as const, refusal: 'Not what that call takes' }
    expect(await gameCall('invites.redeem', { code: 7 }, ORG, deps)).toEqual(refused)
    expect(await gameCall('games.create', { name: ['Tenacity'] }, ORG, deps)).toEqual(refused)
    expect(await gameCall('games.get', null, ORG, deps)).toEqual(refused)
    expect(await gameCall('games.create', { name: 'x'.repeat(81) }, ORG, deps)).toEqual({
      ok: false,
      refusal: 'A Campaign’s name is at most 80 characters'
    })
  })
})

/** What the Game's room shows `actor` of its units, links and primary crawler, as its snapshot carries them. */
async function listing(w: ReturnType<typeof world>, gameId: string, actor = ORG.person) {
  const room = w.game(gameId)
  const [units, links, read] = await Promise.all(
    (['units', 'links', 'read'] as const).map(name => room.act(actor, name, undefined as never))
  )
  const value = <T>(answer: unknown) => (answer as { ok: boolean; value: T }).value
  const listed =
    value<{ id: string; kind: string; ownerId: string | null; body: Record<string, unknown> }[]>(
      units
    ) ?? []
  return {
    pilots: listed
      .filter(u => u.kind === 'pilot')
      .map(u => ({ _id: u.id, ownerId: u.ownerId, body: u.body })),
    crawlers: listed.filter(u => u.kind === 'crawler').map(u => ({ _id: u.id })),
    softLinks: value<{ type: string }[]>(links) ?? [],
    primaryCrawlerId: value<{ primaryCrawlerId: string | null } | null>(read)?.primaryCrawlerId
  }
}

/** A Starter Set Game the Organiser runs, with the player joined. */
async function starterGame(w: ReturnType<typeof world>) {
  const gameId = (await w.call('templates.createGame', { templateId: 'starter-set' })) as string
  await w.call('invites.redeem', { code: await w.call('invites.link', { gameId }) }, PLAYER)
  return { gameId, listed: await listing(w, gameId) }
}

describe('who holds what in a Campaign', () => {
  test('assign, reassign, unassign and remove a unit; the primary crawler; ending the Campaign', async () => {
    const w = world()
    const { gameId, listed } = await starterGame(w)
    const [pilot, other] = listed.pilots
    const crawler = listed.crawlers[0]?._id as string
    const ownerOf = async (id: string | undefined) =>
      (await listing(w, gameId)).pilots.find(p => p._id === id)?.ownerId
    await w.call('ownership.assign', { gameId, entityId: pilot?._id })
    expect(await ownerOf(pilot?._id)).toBe(ORG.person)
    await w.call('ownership.unassign', { gameId, entityId: pilot?._id })
    expect(await ownerOf(pilot?._id)).toBeNull()
    await w.call('ownership.assign', { gameId, entityId: other?._id, userId: PLAYER.person })
    expect(await ownerOf(other?._id)).toBe(PLAYER.person)
    await w.call('ownership.assign', { gameId, entityId: pilot?._id })
    expect(await w.call('entities.remove', { gameId, entityId: pilot?._id })).toBeNull()
    expect(await ownerOf(pilot?._id)).toBeUndefined()
    expect(await w.call('games.setPrimaryCrawler', { gameId, crawlerId: crawler })).toBeNull()
    expect(await w.call('entities.removeCrawler', { gameId, crawlerId: crawler })).toBeNull()
    expect(await listing(w, gameId)).toMatchObject({ crawlers: [] })
    expect(await w.call('invites.reset', { gameId })).toEqual(expect.any(String))
    expect(await gameCall('games.destroy', { gameId }, PLAYER, w.deps)).toEqual({
      ok: false,
      refusal: expect.any(String)
    })
    expect(await w.call('games.destroy', { gameId })).toBeNull()
  })
})

describe('where a unit is, and a move between rooms', () => {
  const shelf = (calls: string[], accept: () => void = () => {}) => ({
    unit: async (_actor: string, id: string) => (id === 'shelf-1' ? { id, kind: 'pilot' } : null),
    profile: async () => null,
    joinedGame: async () => {},
    leftGame: async () => {},
    offer: async () => {
      calls.push('offer')
      return { unitId: 'shelf-1' }
    },
    accept: async () => {
      calls.push('accept')
      accept()
    },
    release: async () => {
      calls.push('release')
    },
    cancel: async () => {
      calls.push('cancel')
    },
    refuseLease: async () => {
      calls.push('refuseLease')
      return 'refused'
    }
  })

  test('a unit on the shelf, in a Campaign, or nowhere the player can see', async () => {
    const w = world({ account: () => shelf([]) as never })
    const { gameId, listed } = await starterGame(w)
    const pilot = listed.pilots[0]?._id as string
    const crawler = listed.crawlers[0]?._id as string
    expect(await w.call('entities.locate', { kind: 'pilot', id: 'shelf-1' })).toEqual({
      id: 'shelf-1',
      gameId: null,
      mayEdit: true
    })
    expect(await w.call('entities.locate', { kind: 'pilot', id: pilot })).toEqual({
      id: pilot,
      gameId,
      mayEdit: false
    })
    expect(await w.call('entities.locate', { kind: 'crawler', id: crawler })).toMatchObject({
      mayEdit: true
    })
    expect(await w.call('entities.locate', { kind: 'crawler', id: crawler }, PLAYER)).toMatchObject(
      { mayEdit: false }
    )
    expect(await w.call('entities.locate', { kind: 'mech', id: 'shelf-1' })).toBeNull()
  })

  test('a move is one handoff; to where it already is, nothing', async () => {
    const calls: string[] = []
    const base = world()
    const w = world({
      account: () => shelf(calls) as never,
      game: id => ({ ...base.game(id), ...shelf(calls) }) as never
    })
    const move = (gameId: string | null, appId = 'shelf-1') =>
      gameCall('entities.move', { kind: 'pilot', appId, gameId }, ORG, w.deps)
    expect(await move(null, 'gone')).toEqual({
      ok: false,
      refusal: 'That build could not be found'
    })
    expect(await move(null)).toEqual({ ok: true, value: null })
    expect(calls).toEqual([])
    expect(await move('g-1')).toEqual({ ok: true, value: null })
    expect(calls).toEqual(['offer', 'accept', 'release'])
  })

  test('a refusal across the handoff keeps its words; a defect stays one', async () => {
    let failure = new Error('A crewmate holds that')
    failure.name = 'RoomRefusal'
    const calls: string[] = []
    const base = world()
    const w = world({
      account: () => shelf(calls) as never,
      game: id =>
        ({
          ...base.game(id),
          ...shelf(calls, () => {
            throw failure
          })
        }) as never
    })
    const move = () =>
      gameCall('entities.move', { kind: 'pilot', appId: 'shelf-1', gameId: 'g-1' }, ORG, w.deps)
    expect(await move()).toEqual({ ok: false, refusal: 'A crewmate holds that' })
    expect(calls).toEqual(['offer', 'accept', 'refuseLease', 'cancel'])
    failure = new Error('disk full')
    await expect(move()).rejects.toThrow('disk full')
  })
})

describe("Discord's channels", () => {
  const bind = (w: ReturnType<typeof world>, channelId: string, gameId: string | null) =>
    w.db.sqlite
      .query(
        'insert into channel_bindings (channel_id, game_id, bound_by, channel_name, bound_at) values (?1, ?2, ?3, ?4, 5)'
      )
      .run(channelId, gameId, ORG.person, `#${channelId}`)
  const roll = { tableName: 'Core Mechanic', rolls: [17] }

  test('the player’s bindings, solo and per Campaign, and the current one', async () => {
    const w = world()
    const { gameId } = await starterGame(w)
    bind(w, 'c-solo', null)
    bind(w, 'c-game', gameId)
    expect(await w.call('channelBindings.mine', {})).toEqual({
      personal: { channelId: 'c-solo', channelName: '#c-solo', boundAt: 5 },
      games: [
        {
          gameId,
          gameName: expect.any(String),
          // Its creator is its Mediator, who binds its channel (ADR-068 §6).
          mayBind: true,
          binding: { channelId: 'c-game', channelName: '#c-game', boundAt: 5 }
        }
      ]
    })
    expect(await w.call('channelBindings.current', {})).toMatchObject({ channelId: 'c-solo' })
    expect(await w.call('channelBindings.current', { gameId })).toMatchObject({
      channelId: 'c-game'
    })
    expect(await w.call('channelBindings.current', {}, PLAYER)).toBeNull()
    expect(await w.call('channelBindings.current', { gameId: 'g-elsewhere' })).toBeNull()
  })

  test('a Campaign’s rolls post only to the channel bound by hand: never the roller’s own, nor Kith.town’s', async () => {
    const w = world()
    const { gameId } = await starterGame(w)
    bind(w, 'c-solo', null)
    bind(w, 'c-kith', gameId)
    w.db.sqlite.query("update channel_bindings set from_kith = 1 where channel_id = 'c-kith'").run()
    expect(await w.call('channelBindings.current', { gameId })).toBeNull()
    expect(await w.call('channelBindings.postRoll', { gameId, roll })).toEqual({ kind: 'unbound' })
    bind(w, 'c-game', gameId)
    expect(await w.call('channelBindings.current', { gameId })).toEqual({
      channelId: 'c-game',
      channelName: '#c-game',
      boundAt: 5
    })
  })

  test('a roll that cannot be posted', async () => {
    const w = world()
    const { gameId } = await starterGame(w)
    const post = (args: object, who = ORG) =>
      gameCall('channelBindings.postRoll', { roll, ...args }, who, w.deps)
    expect(await post({ gameId: 'g-elsewhere' })).toEqual({
      ok: false,
      refusal: 'Not a member of this Campaign'
    })
    expect(await post({ gameId })).toEqual({ ok: true, value: { kind: 'unbound' } })
    bind(w, 'c-game', gameId)
    expect(await post({ gameId, roll: { tableName: 'Core Mechanic', rolls: [0] } })).toEqual({
      ok: true,
      value: { kind: 'failed', channelId: 'c-game', message: 'That roll cannot be posted.' }
    })
    expect(await post({ gameId })).toEqual({
      ok: true,
      value: { kind: 'failed', channelId: 'c-game', message: 'Posting to Discord is not set up.' }
    })
  })

  test('the bot posts it as the pilot, or says why not', async () => {
    const sent: { url: string; body: Record<string, unknown> }[] = []
    let reply: () => Promise<Response> = async () => Response.json({ ok: true, messageId: 'm-1' })
    const w = world({
      bot: {
        fetch: (async (url: string, init: RequestInit) => {
          sent.push({ url, body: JSON.parse(init.body as string) })
          return reply()
        }) as never
      }
    })
    const { gameId, listed } = await starterGame(w)
    const pilot = listed.pilots[0]
    bind(w, 'c-game', gameId)
    const post = (args: object) =>
      gameCall('channelBindings.postRoll', { roll, ...args }, ORG, w.deps)
    expect(await post({ gameId, pilotId: pilot?._id })).toEqual({
      ok: true,
      value: { kind: 'posted', channelId: 'c-game', messageId: 'm-1' }
    })
    expect(sent[0]?.url).toBe(relayUrl(BOT_RELAY_POST_ROLL_PATH))
    expect(sent[0]?.body).toMatchObject({
      channelId: 'c-game',
      tableName: 'Core Mechanic',
      rolls: [17],
      roller: pilot?.body.callsign ?? pilot?.body.name,
      ownerDiscordId: ORG.person
    })
    await post({ gameId })
    expect(sent[1]?.body).toMatchObject({ channelId: 'c-game', roller: 'Org' })
    reply = async () => Response.json({ ok: false, message: 'Missing access' }, { status: 403 })
    expect(await post({ gameId })).toEqual({
      ok: true,
      value: { kind: 'failed', channelId: 'c-game', message: 'Missing access' }
    })
    reply = async () => new Response('nope', { status: 502 })
    expect(await post({ gameId })).toMatchObject({ value: { message: 'The bot did not answer.' } })
    reply = () => Promise.reject(new Error('down'))
    expect(await post({ gameId })).toMatchObject({
      value: { message: 'The bot could not be reached; the post may still arrive.' }
    })
  })
})

/**
 * A Kith gateway in memory (ADR-070): one table, `hollow`, that the Organiser
 * runs, with its Discord channel and one session to come; the player has a
 * seat there. It records each write it was sent.
 */
function fakeKith({ seatedOnKith }: { seatedOnKith?: Set<string> } = {}) {
  const writes: { viewer: string | null; method: string; path: string; body: unknown }[] = []
  let channelId: string | null = '222222222222222222'
  const entry = {
    sessionId: 's-1',
    title: 'Session 4',
    startsAt: 1_800_000_000,
    tally: { in: 1, maybe: 0, out: 0 },
    state: 'SCHEDULED',
    quorum: { rule: 'quorum', required: 3, saidIn: 1, met: false, confirmed: false },
    canAnswer: true,
    myIntent: null as string | null
  }
  /** The player's seat, as Kith keeps it. */
  const seat = {
    name: null as string | null,
    sheetUrl: null as string | null
  }
  const binding = {
    fetch: async (request: Request) => {
      const viewer = request.headers.get('kith-viewer')
      const path = new URL(request.url).pathname.replace(/^\/v1/, '')
      if (request.method !== 'GET') {
        const body = (await request.json()) as { intent?: string }
        writes.push({ viewer, method: request.method, path, body })
        // A Game made here: Kith keeps a table for it (`hollow`, as if made for it).
        if (path === '/site-campaigns')
          return Response.json({ campaignId: 'hollow' }, { status: 201 })
        if (path === '/sessions/s-1/rsvp') entry.myIntent = body.intent ?? null
        if (path === '/homes/hollow/character') Object.assign(seat, body)
        if (path === '/campaigns/hollow/seat' && viewer !== null) seatedOnKith?.add(viewer)
        return Response.json({ ok: true })
      }
      if (path === '/site-campaigns') return Response.json({ campaigns: [] })
      // With `seatedOnKith`, a members-only table: shown to its seats and whoever runs it.
      if (
        seatedOnKith !== undefined &&
        path.startsWith('/campaigns/hollow') &&
        viewer !== ORG.discordId &&
        (viewer === null || !seatedOnKith.has(viewer))
      )
        return Response.json({ error: { code: 'not_found', message: 'No.' } }, { status: 404 })
      if (path === '/campaigns/hollow/table')
        return Response.json({
          campaign: {
            id: 'hollow',
            listing: {
              name: 'The Hollow Crown',
              channelUrl:
                channelId && `https://discord.com/channels/111111111111111111/${channelId}`
            },
            member: viewer === PLAYER.discordId,
            canEdit: viewer === ORG.discordId
          },
          sessions: { upcoming: [entry], past: [] }
        })
      if (path === '/campaigns/hollow/roster')
        return Response.json({
          roster: [
            {
              person: null,
              character: null,
              sheetUrl: null,
              mine: viewer === ORG.discordId,
              role: 'gm',
              state: 'in'
            },
            {
              person: null,
              character: seat.name,
              sheetUrl: seat.sheetUrl,
              // As Kith.town marks a character a site put there.
              ...(seat.name === null ? {} : { characterSite: 'salvageunion' }),
              mine: viewer === PLAYER.discordId,
              role: 'player',
              state: 'in'
            }
          ]
        })
      return Response.json({ error: { code: 'not_found', message: 'No.' } }, { status: 404 })
    }
  }
  /** The channel its GM picks on Kith.town. */
  const channel = (id: string | null) => {
    channelId = id
  }
  return { binding, writes, channel }
}

/** A Game its Mediator took off Kith.town before that was retired: its link gone, its row kept. */
async function takenOffBefore(db: CallDeps['db'], gameId: string) {
  await db.batch([
    db.prepare('delete from kith_links where game_id = ?1').bind(gameId),
    db.prepare('insert into kith_unlinked (game_id, unlinked_at) values (?1, 1)').bind(gameId)
  ])
}

/** The Game on Kith.town's `hollow`, and opened there by its Mediator, as one linked before copies was. */
async function link({ call, db }: Pick<ReturnType<typeof world>, 'call' | 'db'>, gameId: string) {
  await db.prepare("insert or replace into kith_links values (?1, 'hollow', 1)").bind(gameId).run()
  return call('kith.table', { gameId })
}

/** What Kith is told is here of a Game with nobody in it but its Mediator. */
const sideHere = (gameId: string) => ({
  url: `https://salvageunion.io/campaigns/${gameId}`,
  takes: null,
  players: []
})

/** The channel Kith.town gave a Campaign, beside the one bound by hand. */
const kithsChannel = (db: ReturnType<typeof world>['db'], gameId: string) =>
  db
    .prepare(
      'select channel_id as channelId from channel_bindings where game_id = ?1 and from_kith = 1'
    )
    .bind(gameId)
    .first<{ channelId: string }>()

describe('a Campaign run on Kith (ADR-070)', () => {
  const bot = KITH_BOT

  async function linkedWorld() {
    const kith = fakeKith()
    const w = world({ kith: kith.binding, bot: bot as never })
    const gameId = (await w.call('games.create', { name: 'Tenacity', mediator: true })) as string
    const code = (await w.call('invites.link', { gameId })) as string
    await w.call('invites.redeem', { code }, PLAYER)
    return { ...w, kith, gameId }
  }

  test('the Mediator links a table they run; its channel becomes the Campaign’s', async () => {
    const { call, db, gameId } = await linkedWorld()
    expect(await call('kith.table', { gameId })).toEqual({
      campaignId: null,
      table: null,
      why: 'setup'
    })
    const linked = await link({ call, db }, gameId)
    expect(linked).toMatchObject({
      campaignId: 'hollow',
      table: { name: 'The Hollow Crown', runs: true }
    })
    expect(await kithsChannel(db, gameId)).toEqual({ channelId: '222222222222222222' })
    // Rolls wait for one bound by hand.
    expect(await call('channelBindings.current', { gameId })).toBeNull()
    // The player reads it too.
    expect(await call('kith.table', { gameId }, PLAYER)).toMatchObject({ campaignId: 'hollow' })
  })

  test('a channel the Mediator picked by hand stays, beside Kith.town’s', async () => {
    const { call, db, gameId } = await linkedWorld()
    await call('channelBindings.bindPicked', { gameId, channelId: 'c-war' })
    await link({ call, db }, gameId)
    await call('kith.table', { gameId })
    expect(await call('channelBindings.current', { gameId })).toMatchObject({ channelId: 'c-war' })
    expect(await kithsChannel(db, gameId)).toEqual({ channelId: '222222222222222222' })
    // Kith.town's own bound by hand takes both; bound elsewhere again, it is Kith.town's again.
    await call('channelBindings.bindPicked', { gameId, channelId: '222222222222222222' })
    expect(await kithsChannel(db, gameId)).toBeNull()
    await call('kith.table', { gameId })
    expect(await call('channelBindings.current', { gameId })).toMatchObject({
      channelId: '222222222222222222'
    })
    await call('channelBindings.bindPicked', { gameId, channelId: 'c-war' })
    expect(await call('channelBindings.current', { gameId })).toMatchObject({ channelId: 'c-war' })
    expect(await kithsChannel(db, gameId)).toEqual({ channelId: '222222222222222222' })
  })

  test('Kith.town changing to the channel bound by hand leaves the Campaign that one alone', async () => {
    const { call, db, gameId, kith } = await linkedWorld()
    await link({ call, db }, gameId)
    await call('channelBindings.bindPicked', { gameId, channelId: '333333333333333333' })
    kith.channel('333333333333333333')
    await call('kith.table', { gameId })
    expect(await kithsChannel(db, gameId)).toBeNull()
    // Off Kith.town, the one it leaves is released, not kept for news.
    await db.prepare('delete from kith_links where game_id = ?1').bind(gameId).run()
    await call('channelBindings.bindPicked', { gameId, channelId: '222222222222222222' })
    expect(await kithsChannel(db, gameId)).toBeNull()
  })

  test('a channel picked later on Kith.town becomes the Campaign’s; one unbound here stays so until Kith.town’s changes', async () => {
    const { call, db, deps, gameId, kith } = await linkedWorld()
    const current = () => kithsChannel(db, gameId)
    kith.channel(null)
    await link({ call, db }, gameId)
    await call('kith.table', { gameId })
    expect(await current()).toBeNull()

    kith.channel('222222222222222222')
    // A player looking binds nothing.
    await call('kith.table', { gameId }, PLAYER)
    expect(await current()).toBeNull()
    await call('kith.table', { gameId })
    expect(await current()).toMatchObject({ channelId: '222222222222222222' })

    kith.channel('333333333333333333')
    await call('kith.table', { gameId })
    expect(await current()).toMatchObject({ channelId: '333333333333333333' })

    await deps.db.prepare('delete from channel_bindings where game_id = ?1').bind(gameId).run()
    await call('kith.table', { gameId })
    expect(await current()).toBeNull()
    kith.channel('444444444444444444')
    await call('kith.table', { gameId })
    expect(await current()).toMatchObject({ channelId: '444444444444444444' })
  })

  test('of two Campaigns linked to one Kith.town campaign, neither takes the channel from the other', async () => {
    const { call, db, gameId, kith } = await linkedWorld()
    const other = (await call('games.create', { name: 'Other', mediator: true })) as string
    await link({ call, db }, gameId)
    await link({ call, db }, other)
    kith.channel('333333333333333333')
    await call('kith.table', { gameId: other })
    expect(await kithsChannel(db, other)).toBeNull()
    expect(await kithsChannel(db, gameId)).toEqual({
      channelId: '222222222222222222'
    })
  })

  test('while the bot is asked, one picked by hand stays beside Kith.town’s; an unlink binds nothing', async () => {
    for (const meanwhile of ['pick', 'unlink'] as const) {
      const kith = fakeKith()
      let asked: (() => Promise<unknown>) | null = null
      const slow = {
        fetch: async () => {
          const first = asked
          asked = null
          await first?.()
          return KITH_BOT.fetch()
        }
      }
      const { call, db, deps } = world({ kith: kith.binding, bot: slow as never })
      const gameId = (await call('games.create', { name: 'Tenacity', mediator: true })) as string
      kith.channel(null)
      await link({ call, db }, gameId)
      kith.channel('222222222222222222')
      asked = () =>
        meanwhile === 'pick'
          ? call('channelBindings.bindPicked', { gameId, channelId: 'c-war' })
          : deps.db.prepare('delete from kith_links where game_id = ?1').bind(gameId).run()
      await call('kith.table', { gameId })
      const now = await call('channelBindings.current', { gameId })
      const given = await kithsChannel(db, gameId)
      const noted = await deps.db
        .prepare('select channel_id from kith_channels where game_id = ?1')
        .bind(gameId)
        .first<{ channel_id: string | null }>()
      expect(noted?.channel_id ?? null).toBe(meanwhile === 'pick' ? '222222222222222222' : null)
      if (meanwhile === 'pick') expect(now).toMatchObject({ channelId: 'c-war' })
      else expect(now).toBeNull()
      expect(given?.channelId ?? null).toBe(meanwhile === 'pick' ? '222222222222222222' : null)
    }
  })

  test('a category another Campaign holds stays that Campaign’s', async () => {
    const { call, db, gameId } = await linkedWorld()
    const other = (await call('games.create', { name: 'Other', mediator: true })) as string
    await call('channelBindings.bindPicked', { gameId: other, channelId: 'c-cat' })
    await link({ call, db }, gameId)
    expect(await call('channelBindings.current', { gameId: other })).toMatchObject({
      channelId: 'c-cat'
    })
    expect(await kithsChannel(db, gameId)).toBeNull()
  })

  test('a channel the bot says the Mediator cannot see is not bound', async () => {
    const kith = fakeKith()
    const w = world({ kith: kith.binding })
    const gameId = (await w.call('games.create', { name: 'Tenacity', mediator: true })) as string
    await link(w, gameId)
    expect(await kithsChannel(w.db, gameId)).toBeNull()
  })

  test('a seated player answers the next session, and their pilot goes on their seat once', async () => {
    const { call, db, game, gameId, kith } = await linkedWorld()
    await link({ call, db }, gameId)
    await game(gameId).act(PLAYER.discordId, 'createUnit', {
      id: 'p1',
      kind: 'pilot',
      body: pilotFixture({ id: 'p1', name: 'Brick' })
    } as never)
    await call('kith.character', { gameId }, PLAYER)
    await call('kith.character', { gameId }, PLAYER)
    const seats = kith.writes.filter(w => w.path === '/homes/hollow/character')
    // Unshared, the seat gets the name and no sheet, and only once while it stays so.
    expect(seats).toEqual([
      {
        viewer: PLAYER.discordId,
        method: 'PUT',
        path: '/homes/hollow/character',
        body: { name: 'Brick', sheetUrl: null }
      }
    ])
    const answered = (await call(
      'kith.answer',
      { gameId, sessionId: 's-1', intent: 'maybe' },
      PLAYER
    )) as { table: { next: { myIntent: string } } }
    expect(answered.table.next.myIntent).toBe('maybe')
    expect(
      (
        await gameCall(
          'kith.answer',
          { gameId, sessionId: 's-9', intent: 'in' },
          PLAYER,
          world().deps
        )
      )?.ok
    ).toBe(false)
  })

  test('a Campaign made here asks Kith.town for its side at once, as its Mediator', async () => {
    const { kith, gameId } = await linkedWorld()
    expect(kith.writes.filter(w => w.path === '/site-campaigns')).toEqual([
      {
        viewer: ORG.discordId,
        method: 'POST',
        path: '/site-campaigns',
        body: { siteCampaignId: gameId, name: 'Tenacity', site: sideHere(gameId) }
      }
    ])
  })

  test('Kith.town going away once a Campaign is made leaves it made', async () => {
    let up = true
    const there = fakeKith()
    const fetch = async (request: Request) => {
      if (!up) throw new Error('away')
      return there.binding.fetch(request)
    }
    const w = world({ kith: { fetch } as never })
    // The setup (and its one retry) runs after the answer; the Game is already made.
    const deps = { ...w.deps, waitUntil: () => undefined }
    const made = await gameCall('games.create', { name: 'Alone' }, ORG, deps)
    up = false
    await setUpAfter(deps, ORG, { name: 'games.create', args: { name: 'Alone' }, answer: made })
    expect(made).toMatchObject({ ok: true })
    const gameId = (made as { value: string }).value
    expect(await w.call('kith.table', { gameId })).toEqual({
      campaignId: null,
      table: null,
      why: 'setup'
    })
  })

  test('a picked campaign with a name longer than Kith takes from a site is sent cut', async () => {
    const kith = kithAnswering({ campaignId: 'salt', name: 'S'.repeat(120), gm: ORG.discordId })
    const w = world({ kith: kith.binding })
    await gameCall('kith.start', { link: true }, ORG, w.deps)
    const args = { name: 'The Salt Road', campaignId: 'salt' }
    expect(await gameCall('games.create', args, ORG, w.deps)).toMatchObject({ ok: true })
    expect(kith.state.asked[0]?.body).toMatchObject({ name: 'S'.repeat(100) })
  })

  test('a picked campaign is asked for again once made, and another way to start it is refused', async () => {
    const kith = kithAnswering({ campaignId: 'salt', name: 'The Salt Road', gm: ORG.discordId })
    const w = world({ kith: kith.binding })
    await gameCall('kith.start', { link: true }, ORG, w.deps)
    const unlisted = (gameId: string) => ({
      ...w.deps.game(gameId),
      republish: () => Promise.reject(new Error('D1 away'))
    })
    const args = { name: 'The Salt Road', campaignId: 'salt' }
    const away = { ...w.deps, game: unlisted as unknown as typeof w.deps.game }
    await expect(gameCall('games.create', args, ORG, away)).rejects.toThrow('D1 away')
    const starter = { templateId: 'starter-set', campaignId: 'salt' }
    const deferred: Promise<unknown>[] = []
    const deps = {
      ...w.deps,
      waitUntil: (work: Promise<unknown>) => void deferred.push(work.catch(() => null))
    }
    expect(await gameCall('templates.createGame', starter, ORG, deps)).toEqual({
      ok: false,
      refusal: START_REFUSALS.already
    })
    // The Game there gets its Kith side all the same.
    const kept = kith.state.asked.length
    await Promise.all(deferred)
    const made = await w.db.prepare('select game_id from games').first<{ game_id: string }>()
    const siteCampaignId = made?.game_id ?? ''
    const site = sideHere(siteCampaignId)
    expect(kith.state.asked.slice(kept).map(x => x.body)).toEqual([
      { siteCampaignId, name: 'The Salt Road', campaignId: 'salt', site }
    ])
    // Pressed once more as it was, its answer lost, it is the same Game.
    expect(await gameCall('games.create', args, ORG, deps)).toEqual({
      ok: true,
      value: made?.game_id
    })
  })

  test('a new Campaign asks Kith after its answer where the Worker can', async () => {
    const kith = fakeKith()
    const deferred: Promise<unknown>[] = []
    const w = world({ kith: kith.binding })
    const deps = { ...w.deps, waitUntil: (work: Promise<unknown>) => void deferred.push(work) }
    const gameId = await gameCall('games.create', { name: 'Later' }, ORG, deps)
    await setUpAfter(deps, ORG, { name: 'games.create', args: { name: 'Later' }, answer: gameId })
    expect(gameId).toMatchObject({ ok: true })
    expect(deferred).toHaveLength(1)
    await Promise.all(deferred)
    expect(kith.writes.filter(x => x.path === '/site-campaigns')).toHaveLength(1)
  })

  test('a Campaign taken off Kith.town stays off: Kith adopting it later is refused', async () => {
    const { call, db, deps, gameId } = await linkedWorld()
    await link({ call, db }, gameId)
    await takenOffBefore(deps.db, gameId)
    await expect(
      adopt(
        { discordId: '111111111111111111', gameId, kithCampaignId: 'hollow' } as never,
        { ...deps, sql: d1Sql(deps.db as never) } as never
      )
    ).rejects.toThrow('took that Campaign off Kith.town')
    expect(await call('kith.table', { gameId })).toEqual({
      campaignId: null,
      table: null,
      off: true
    })
  })

  test('a Campaign taken off before Kith linked it stays off too', async () => {
    const { call, deps, gameId } = await linkedWorld()
    expect(await call('kith.table', { gameId })).toEqual({
      campaignId: null,
      table: null,
      why: 'setup'
    })
    await takenOffBefore(deps.db, gameId)
    expect(await call('kith.table', { gameId })).toMatchObject({ off: true })
    await expect(
      adopt(
        { discordId: '111111111111111111', gameId, kithCampaignId: 'hollow' } as never,
        { ...deps, sql: d1Sql(deps.db as never) } as never
      )
    ).rejects.toThrow('took that Campaign off Kith.town')
  })

  test('without the binding the Campaign reads as linked, with no table to show', async () => {
    const w = world()
    const gameId = (await w.call('games.create', { name: 'Quiet', mediator: true })) as string
    await w.deps.db.prepare("insert into kith_links values (?1, 'hollow', 1)").bind(gameId).run()
    expect(await w.call('kith.table', { gameId })).toEqual({
      campaignId: 'hollow',
      table: null,
      why: 'away'
    })
  })
})

describe('a Kith table made here too (ADR-070 §6)', () => {
  const INPUT = {
    discordId: '111111111111111111',
    name: 'Morgan',
    avatarUrl: null,
    kithCampaignId: 'hollow-crown',
    campaignName: 'The Hollow Crown'
  }
  const kithWorld = () => {
    const w = world()
    const deps = { ...w.deps, sql: d1Sql(w.db as never) }
    return { ...w, deps }
  }

  test('never asks Kith back for a side of a Campaign Kith itself asked for', async () => {
    const kith = fakeKith()
    const w = world({ kith: kith.binding })
    await provision(INPUT, { ...w.deps, sql: d1Sql(w.db as never) }, 5000)
    expect(kith.writes.filter(x => x.path === '/site-campaigns')).toEqual([])
  })

  test('makes the Mediator an account, a Campaign named for the Kith table they mediate, linked to it', async () => {
    const { db, deps } = kithWorld()
    const made = await provision(INPUT, deps, 5000)
    expect(made.url).toBe(`https://salvageunion.io/campaigns/${made.gameId}`)
    const account = await db
      .prepare('select name from accounts where discord_id = ?1')
      .bind(INPUT.discordId)
      .first<{ name: string }>()
    expect(account?.name).toBe('Morgan')
    const member = await db
      .prepare('select mediator from memberships where game_id = ?1 and discord_id = ?2')
      .bind(made.gameId, await accountIdOf(deps.sql, INPUT.discordId))
      .first<{ mediator: number }>()
    expect(member).toEqual({ mediator: 1 })
    const game = await db
      .prepare('select name from games where game_id = ?1')
      .bind(made.gameId)
      .first<{ name: string }>()
    expect(game?.name).toBe('The Hollow Crown')
    const link = await db
      .prepare('select kith_campaign_id from kith_links where game_id = ?1')
      .bind(made.gameId)
      .first<{ kith_campaign_id: string }>()
    expect(link?.kith_campaign_id).toBe('hollow-crown')
  })

  test('answers the same Campaign when asked twice, or twice at once', async () => {
    const { db, deps } = kithWorld()
    const [a, b] = await Promise.all([provision(INPUT, deps), provision(INPUT, deps)])
    expect(a).toEqual(b)
    expect(await provision(INPUT, deps)).toEqual(a)
    const links = await db.prepare('select count(*) as n from kith_links').first<{ n: number }>()
    expect(links?.n).toBe(1)
  })

  test('asked again after its Mediator took it off Kith.town, the Campaign stays off and Kith hears so', async () => {
    const { db, deps } = kithWorld()
    const made = await provision(INPUT, deps)
    await db.batch([
      db.prepare('delete from kith_links where game_id = ?1').bind(made.gameId),
      db
        .prepare('insert into kith_unlinked (game_id, unlinked_at) values (?1, 1)')
        .bind(made.gameId)
    ])
    await expect(provision(INPUT, deps)).rejects.toThrow('took that Campaign off Kith.town')
    const links = await db.prepare('select count(*) as n from kith_links').first<{ n: number }>()
    expect(links?.n).toBe(0)
  })

  test('another person’s Campaign on the same Kith table is not theirs', async () => {
    const { db, deps } = kithWorld()
    const theirs = await provision({ ...INPUT, discordId: '222222222222222222' }, deps)
    const mine = await provision(INPUT, deps)
    expect(mine.gameId).not.toBe(theirs.gameId)
    const links = await db.prepare('select count(*) as n from kith_links').first<{ n: number }>()
    expect(links?.n).toBe(2)
  })

  test('answers a Campaign they linked themselves as its Organiser, but not one they only play in', async () => {
    const { db, deps, call } = kithWorld()
    const me = { discordId: INPUT.discordId, person: 'a-me', accountId: 'a-me' }
    signedIn(db, { ...me, name: 'Morgan' })
    const link = (gameId: string, kith: string) =>
      db
        .prepare('insert into kith_links (game_id, kith_campaign_id, linked_at) values (?1, ?2, 1)')
        .bind(gameId, kith)
        .run()
    const own = (await call('games.create', { name: 'Own' }, me)) as string
    await link(own, INPUT.kithCampaignId)
    expect((await provision(INPUT, deps)).gameId).toBe(own)

    const theirs = (await call('games.create', { name: 'Theirs' })) as string
    await link(theirs, 'their-table')
    await db
      .prepare(
        'insert into memberships (game_id, discord_id, mediator, organizer) values (?1, ?2, 0, 0)'
      )
      .bind(theirs, me.person)
      .run()
    expect((await provision({ ...INPUT, kithCampaignId: 'their-table' }, deps)).gameId).not.toBe(
      theirs
    )
  })

  test('a call that failed partway, asked again, makes the same Campaign', async () => {
    const { db, deps } = kithWorld()
    let fail = true
    const flaky = {
      ...deps,
      game: (gameId: string) => {
        const room = deps.game(gameId)
        return {
          ...room,
          republish: async () => {
            if (fail) {
              fail = false
              throw new Error('room away')
            }
            return room.republish()
          }
        } as unknown as GameRoomStub
      }
    }
    await expect(provision(INPUT, flaky)).rejects.toThrow('room away')
    const made = await provision(INPUT, flaky)
    const chosen = await db
      .prepare('select game_id from kith_provisions')
      .all<{ game_id: string }>()
    expect(chosen.results.map(r => r.game_id)).toEqual([made.gameId])
    const games = await db.prepare('select count(*) as n from games').first<{ n: number }>()
    expect(games?.n).toBe(1)
  })

  test('a Campaign ended lets go of its Kith table, and asking again makes a new one', async () => {
    const { db, deps } = kithWorld()
    const first = await provision(INPUT, deps)
    // The room publishes the Game as gone once it has ended.
    await publish(db, `game:${first.gameId}`, { roster: { gameId: first.gameId, game: null } })
    expect((await provision(INPUT, deps)).gameId).not.toBe(first.gameId)
  })

  test('answers a made Campaign as it stands: unlinked stays unlinked, and Mediator stays handed on', async () => {
    const { db, deps } = kithWorld()
    const made = await provision(INPUT, deps)
    await db.prepare('delete from kith_links where game_id = ?1').bind(made.gameId).run()
    expect(await provision(INPUT, deps)).toEqual(made)
    const link = await db
      .prepare('select 1 from kith_links where game_id = ?1')
      .bind(made.gameId)
      .first()
    expect(link).toBeNull()
  })

  test('a Mediator who left the Campaign made for them gets a new one', async () => {
    const { db, deps } = kithWorld()
    const made = await provision(INPUT, deps)
    await db
      .prepare('delete from memberships where game_id = ?1 and discord_id = ?2')
      .bind(made.gameId, await accountIdOf(deps.sql, INPUT.discordId))
      .run()
    expect((await provision(INPUT, deps)).gameId).not.toBe(made.gameId)
  })

  test('a call that made the Campaign but not its link, asked again, links it', async () => {
    const { db, deps } = kithWorld()
    const made = await provision(INPUT, deps)
    await db.prepare('delete from kith_links where game_id = ?1').bind(made.gameId).run()
    await db.prepare('update kith_provisions set linked_at = null').run()
    expect(await provision({ ...INPUT, campaignName: 'Iron Coast' }, deps)).toEqual(made)
    const link = await db
      .prepare('select kith_campaign_id from kith_links where game_id = ?1')
      .bind(made.gameId)
      .first<{ kith_campaign_id: string }>()
    expect(link?.kith_campaign_id).toBe('hollow-crown')
    // Its name is Kith.town's copy's to change.
    const game = await db.prepare('select name from games').first<{ name: string }>()
    expect(game?.name).toBe(INPUT.campaignName)
  })

  test('a call asked again leaves a Campaign linked since to another table as it is', async () => {
    const { db, deps } = kithWorld()
    const made = await provision(INPUT, deps)
    await db
      .prepare("update kith_links set kith_campaign_id = 'other-table' where game_id = ?1")
      .bind(made.gameId)
      .run()
    await db.prepare('update kith_provisions set linked_at = null').run()
    await provision(INPUT, deps)
    const link = await db
      .prepare('select kith_campaign_id from kith_links where game_id = ?1')
      .bind(made.gameId)
      .first<{ kith_campaign_id: string }>()
    expect(link?.kith_campaign_id).toBe('other-table')
  })

  test('a call asked again leaves a Mediator handed on, though its link was never finished', async () => {
    const { db, deps } = kithWorld()
    const made = await provision(INPUT, deps)
    await db.prepare('update memberships set mediator = 0').run()
    await db.prepare('update kith_provisions set linked_at = null').run()
    expect(await provision(INPUT, deps)).toEqual(made)
    const member = await db
      .prepare('select mediator from memberships where game_id = ?1 and discord_id = ?2')
      .bind(made.gameId, await accountIdOf(deps.sql, INPUT.discordId))
      .first<{ mediator: number }>()
    expect(member?.mediator).toBe(0)
  })

  test('a Campaign they linked by hand since a call failed stands in for the one not made', async () => {
    const { db, deps, call } = kithWorld()
    const me = { discordId: INPUT.discordId, person: 'a-me', accountId: 'a-me' }
    signedIn(db, { ...me, name: 'Morgan' })
    await db
      .prepare(
        "insert into kith_provisions (discord_id, kith_campaign_id, game_id, made_at) values (?1, ?2, 'never-made', 1)"
      )
      .bind(me.person, INPUT.kithCampaignId)
      .run()
    const own = (await call('games.create', { name: 'Own' }, me)) as string
    await db
      .prepare('insert into kith_links (game_id, kith_campaign_id, linked_at) values (?1, ?2, 1)')
      .bind(own, INPUT.kithCampaignId)
      .run()
    expect((await provision(INPUT, deps)).gameId).toBe(own)
    const rows = await db
      .prepare('select count(*) as n from kith_provisions')
      .first<{ n: number }>()
    expect(rows?.n).toBe(0)
  })

  test('the Campaign they linked by hand is answered once the one Kith made isn’t linked to the table any more', async () => {
    const { db, deps, call } = kithWorld()
    const made = await provision(INPUT, deps)
    const person = (await accountIdOf(deps.sql, INPUT.discordId)) as string
    await db
      .prepare("update kith_links set kith_campaign_id = 'other-table' where game_id = ?1")
      .bind(made.gameId)
      .run()
    // With none linked by hand, the one Kith made is all there is to answer.
    expect(await provision(INPUT, deps)).toEqual(made)
    const me = { discordId: INPUT.discordId, person, accountId: person }
    const own = (await call('games.create', { name: 'Own' }, me)) as string
    await db
      .prepare('insert into kith_links (game_id, kith_campaign_id, linked_at) values (?1, ?2, 1)')
      .bind(own, INPUT.kithCampaignId)
      .run()
    expect((await provision(INPUT, deps)).gameId).toBe(own)
    // From now on it is the table's here, even with the one Kith made linked back to it.
    await db
      .prepare('update kith_links set kith_campaign_id = ?2 where game_id = ?1')
      .bind(made.gameId, INPUT.kithCampaignId)
      .run()
    expect((await provision(INPUT, deps)).gameId).toBe(own)
    expect((await gameFor(db, INPUT.kithCampaignId)) as object).toMatchObject({ gameId: own })
    // Unlinked both, it is answered as it stands, and no other is made.
    await db.prepare('delete from kith_links').run()
    expect((await provision(INPUT, deps)).gameId).toBe(own)
  })

  test('of two Campaigns linked by hand, the one Kith adopted for the table is answered', async () => {
    const { db, deps, call } = kithWorld()
    const made = await provision(INPUT, deps)
    await db.prepare('delete from kith_links').run()
    const person = (await accountIdOf(deps.sql, INPUT.discordId)) as string
    const me = { discordId: INPUT.discordId, person, accountId: person }
    const linked = async (name: string, at: number) => {
      const id = (await call('games.create', { name }, me)) as string
      await db
        .prepare(
          'insert into kith_links (game_id, kith_campaign_id, linked_at) values (?1, ?2, ?3)'
        )
        .bind(id, INPUT.kithCampaignId, at)
        .run()
      return id
    }
    await linked('First', 1)
    const adopted = await linked('Adopted', 2)
    await db
      .prepare('insert into kith_adoptions values (?1, ?2, ?3, 2, 1)')
      .bind(adopted, INPUT.kithCampaignId, person)
      .run()
    expect(made.gameId).not.toBe(adopted)
    expect((await provision(INPUT, deps)).gameId).toBe(adopted)
    expect((await gameFor(db, INPUT.kithCampaignId)) as object).toMatchObject({ gameId: adopted })
  })

  test('keeps no avatar that is not their Discord avatar', async () => {
    const { db, deps } = kithWorld()
    await provision(
      { ...INPUT, avatarUrl: 'https://cdn.discordapp.com/attachments/1/2/image.png' },
      deps
    )
    const account = await db
      .prepare('select avatar_url from accounts where discord_id = ?1')
      .bind(INPUT.discordId)
      .first<{ avatar_url: string | null }>()
    expect(account?.avatar_url).toBeNull()
  })

  test('refuses what is not a Discord account, a Kith table or a name, making nothing', async () => {
    const { db, deps } = kithWorld()
    await expect(provision({ ...INPUT, discordId: 'nope' }, deps)).rejects.toBeInstanceOf(
      ProvisionRefusal
    )
    await expect(provision({ ...INPUT, kithCampaignId: 'a/b' }, deps)).rejects.toBeInstanceOf(
      ProvisionRefusal
    )
    await expect(provision({ ...INPUT, campaignName: ' ' }, deps)).rejects.toThrow(
      'A Campaign needs a name'
    )
    const accounts = await db.prepare('select count(*) as n from accounts').first<{ n: number }>()
    expect(accounts?.n).toBe(2)
  })
})

describe('a Campaign made here alone, linked to the Kith table back-ported for it (ADR-070 §6)', () => {
  const kithWorld = () => {
    const w = world()
    const deps = { ...w.deps, sql: d1Sql(w.db as never) }
    signedIn(w.db, { ...ME, name: 'Morgan' })
    return { ...w, deps }
  }
  const ME = { discordId: '111111111111111111', person: 'a-me', accountId: 'a-me' }
  const linkOf = (db: ReturnType<typeof world>['db'], gameId: string) =>
    db
      .prepare('select kith_campaign_id from kith_links where game_id = ?1')
      .bind(gameId)
      .first<{ kith_campaign_id: string }>()

  test('links a Campaign its Organiser runs, and answers its address; again answers the same', async () => {
    const { db, deps, call } = kithWorld()
    const gameId = (await call('games.create', { name: 'Alone' }, ME)) as string
    const input = { discordId: ME.discordId, gameId, kithCampaignId: 'alone' }
    expect(await adopt(input, deps, 7)).toEqual({
      gameId,
      url: `https://salvageunion.io/campaigns/${gameId}`
    })
    expect(await adopt(input, deps)).toEqual(await adopt(input, deps))
    expect((await linkOf(db, gameId))?.kith_campaign_id).toBe('alone')
  })

  test('refuses someone who only plays in the Campaign, or is not in it', async () => {
    const { db, deps, call } = kithWorld()
    const gameId = (await call('games.create', { name: 'Alone' }, ME)) as string
    await db
      .prepare('insert into memberships (game_id, discord_id) values (?1, ?2)')
      .bind(gameId, '222222222222222222')
      .run()
    for (const discordId of ['222222222222222222', '333333333333333333'])
      await expect(adopt({ discordId, gameId, kithCampaignId: 'alone' }, deps)).rejects.toThrow(
        'They no longer run that Campaign'
      )
    expect(await linkOf(db, gameId)).toBeNull()
  })

  test('never moves a Campaign linked to another Kith table', async () => {
    const { db, deps, call } = kithWorld()
    const gameId = (await call('games.create', { name: 'Alone' }, ME)) as string
    await db.prepare("insert into kith_links values (?1, 'theirs', 1)").bind(gameId).run()
    await expect(
      adopt({ discordId: ME.discordId, gameId, kithCampaignId: 'alone' }, deps)
    ).rejects.toThrow('That Campaign is linked to another Kith.town campaign')
    expect((await linkOf(db, gameId))?.kith_campaign_id).toBe('theirs')
    const claimed = await db
      .prepare('select count(*) as n from kith_adoptions')
      .first<{ n: number }>()
    expect(claimed?.n).toBe(0)
  })

  test('handed over before it could be linked, Kith is told the new GM and asks again', async () => {
    const { db, deps, call } = kithWorld()
    const gameId = (await call('games.create', { name: 'Alone' }, ME)) as string
    await db.prepare('update memberships set mediator = 0 where game_id = ?1').bind(gameId).run()
    await db
      .prepare('insert into memberships (game_id, discord_id, mediator) values (?1, ?2, 1)')
      .bind(gameId, '222222222222222222')
      .run()
    const asked: unknown[] = []
    const kith = {
      fetch: async (request: Request) => {
        asked.push(await request.json())
        return Response.json({ outcome: 'changed' })
      }
    }
    const input = { discordId: ME.discordId, gameId, kithCampaignId: 'alone' }
    // No refusal, which Kith would keep.
    await expect(adopt(input, { ...deps, kith } as never)).rejects.not.toBeInstanceOf(
      ProvisionRefusal
    )
    expect(asked).toEqual([
      { siteCampaignId: gameId, campaignId: 'alone', gm: '222222222222222222' }
    ])
    expect(await linkOf(db, gameId)).toBeNull()
    // Not known there yet, or on another game site too, which holds it there: asked again too,
    // until she signs in or it leaves.
    for (const outcome of ['unknown-gm', 'elsewhere']) {
      const held = {
        fetch: async (request: Request) =>
          Response.json({ outcome: 'gm' in ((await request.json()) as object) ? outcome : 'none' })
      }
      const waits = adopt(input, { ...deps, kith: held } as never)
      await expect(waits).rejects.not.toBeInstanceOf(ProvisionRefusal)
      expect(await linkOf(db, gameId)).toBeNull()
    }
    // She runs it there already, made its GM on Kith: linked as hers.
    const none = {
      fetch: async (request: Request) =>
        Response.json({
          outcome: request.headers.get('kith-viewer') === '222222222222222222' ? 'changed' : 'none'
        })
    }
    await adopt(input, { ...deps, kith: none } as never).catch(() => undefined)
    expect((await linkOf(db, gameId))?.kith_campaign_id).toBe('alone')
  })

  test('refuses a member who no longer mediates: only the Mediator runs it', async () => {
    const { db, deps, call } = kithWorld()
    const gameId = (await call('games.create', { name: 'Alone' }, ME)) as string
    // Handed over: ME plays on, somebody else mediates.
    await db
      .prepare('update memberships set mediator = 0 where game_id = ?1 and discord_id = ?2')
      .bind(gameId, ME.person)
      .run()
    await db
      .prepare('insert into memberships (game_id, discord_id, mediator) values (?1, ?2, 1)')
      .bind(gameId, '222222222222222222')
      .run()
    await expect(
      adopt({ discordId: ME.discordId, gameId, kithCampaignId: 'alone' }, deps)
    ).rejects.toThrow('They no longer run that Campaign')
    expect(await linkOf(db, gameId)).toBeNull()
  })

  test('is done once: an unlink since holds, and the table is no other Campaign’s', async () => {
    const { db, deps, call } = kithWorld()
    const gameId = (await call('games.create', { name: 'Alone' }, ME)) as string
    const input = { discordId: ME.discordId, gameId, kithCampaignId: 'alone' }
    await adopt(input, deps)
    await db.prepare('delete from kith_links where game_id = ?1').bind(gameId).run()
    expect((await adopt(input, deps)).gameId).toBe(gameId)
    expect(await linkOf(db, gameId)).toBeNull()
    const other = (await call('games.create', { name: 'Other' }, ME)) as string
    await expect(adopt({ ...input, gameId: other }, deps)).rejects.toThrow(
      'That Kith.town campaign is another Campaign’s'
    )
  })

  test('its Mediator links it, and a Campaign that ends lets go of it', async () => {
    const { db, deps, call } = kithWorld()
    const gameId = (await call('games.create', { name: 'Alone' }, ME)) as string
    await adopt({ discordId: ME.discordId, gameId, kithCampaignId: 'alone' }, deps)
    expect((await linkOf(db, gameId))?.kith_campaign_id).toBe('alone')
    await publish(db, `game:${gameId}`, { roster: { gameId, game: null } })
    const left = await db.prepare('select count(*) as n from kith_adoptions').first<{ n: number }>()
    expect(left?.n).toBe(0)
  })

  test('refuses what is not a Kith.town account, a Kith table or a Campaign', async () => {
    const { deps } = kithWorld()
    const ok = { discordId: '111111111111111111', gameId: 'g', kithCampaignId: 'alone' }
    await expect(adopt({ ...ok, discordId: 'nope' }, deps)).rejects.toThrow(
      'Not a Kith.town account'
    )
    await expect(adopt({ ...ok, kithCampaignId: 'a b' }, deps)).rejects.toThrow(
      'Not a Kith.town campaign'
    )
    await expect(adopt({ ...ok, gameId: '' }, deps)).rejects.toThrow('Not a Campaign')
  })
})

describe('a player seated here because they joined the Kith table (ADR-070 §6)', () => {
  const GM = {
    discordId: '111111111111111111',
    name: 'Morgan',
    avatarUrl: null,
    kithCampaignId: 'hollow-crown',
    campaignName: 'The Hollow Crown'
  }
  const RILEY = {
    discordId: '333333333333333333',
    name: 'Riley',
    avatarUrl: null,
    kithCampaignId: 'hollow-crown',
    gm: '111111111111111111'
  }
  const kithWorld = () => {
    const w = world()
    const deps = { ...w.deps, sql: d1Sql(w.db as never) }
    return { ...w, deps }
  }
  const memberOf = (db: ReturnType<typeof world>['db'], gameId: string, person: string) =>
    db
      .prepare('select mediator from memberships where game_id = ?1 and discord_id = ?2')
      .bind(gameId, person)
      .first<{ mediator: number }>()
  /** Somebody with an account here, as a call names its caller. */
  const callerOf = async (sql: ReturnType<typeof d1Sql>, discordId: string) => {
    const accountId = await accountIdOf(sql, discordId)
    if (accountId === null) throw new Error(`${discordId} has no account`)
    return { discordId, person: accountId, accountId }
  }

  test('joins them as a player through the Campaign’s own invite, minting it if need be', async () => {
    const { db, deps, notesOf } = kithWorld()
    const made = await provision(GM, deps)
    expect(await db.prepare('select 1 from invites').first()).toBeNull()
    expect(await seat(RILEY, deps, 9)).toEqual(made)
    const { person } = await callerOf(deps.sql, RILEY.discordId)
    expect(await memberOf(db, made.gameId, person)).toEqual({ mediator: 0 })
    const account = await db
      .prepare('select name from accounts where discord_id = ?1')
      .bind(RILEY.discordId)
      .first<{ name: string }>()
    expect(account?.name).toBe('Riley')
    expect(notesOf(person).has(made.gameId)).toBe(true)
    expect(await seated(db, deps.sql, RILEY)).toEqual({ seated: true, gm: GM.discordId })
    expect(await seated(db, deps.sql, { ...RILEY, discordId: GM.discordId })).toEqual({
      seated: false,
      gm: GM.discordId
    })
  })

  test('uses the invite the Campaign has, and seats a member no further', async () => {
    const { db, deps, game } = kithWorld()
    const made = await provision(GM, deps)
    const me = await callerOf(deps.sql, GM.discordId)
    const code = await act(game(made.gameId), me.person, 'inviteCode', undefined as never)
    await seat(RILEY, deps)
    await seat(RILEY, deps)
    await seat({ ...RILEY, discordId: GM.discordId }, deps)
    const invite = await db.prepare('select code from invites').first<{ code: string }>()
    expect(invite?.code).toBe(code)
    expect(await memberOf(db, made.gameId, me.person)).toEqual({ mediator: 1 })
    const n = await db.prepare('select count(*) as n from memberships').first<{ n: number }>()
    expect(n?.n).toBe(2)
  })

  test('refuses when nothing here, or more than one Campaign, is linked to the table', async () => {
    const { db, deps } = kithWorld()
    await expect(seat(RILEY, deps)).rejects.toThrow(
      'No Campaign here is linked to that Kith.town campaign'
    )
    expect(await seated(db, deps.sql, RILEY)).toEqual({ seated: false, gm: null })
    await provision(GM, deps)
    await provision({ ...GM, discordId: '222222222222222222' }, deps)
    await expect(seat(RILEY, deps)).rejects.toThrow('More than one Campaign')
    await expect(seat(RILEY, deps)).rejects.toBeInstanceOf(ProvisionRefusal)
    expect(await seated(db, deps.sql, RILEY)).toEqual({ seated: false, gm: null, several: true })
    await expect(seat({ ...RILEY, discordId: 'x' }, deps)).rejects.toThrow(
      'Not a Kith.town account'
    )
    await expect(seat({ ...RILEY, kithCampaignId: 'a b' }, deps)).rejects.toThrow(
      'Not a Kith table'
    )
    expect(await seated(db, deps.sql, { ...RILEY, discordId: 'x' })).toEqual({
      seated: false,
      gm: null
    })
  })

  test('refuses unless the Campaign’s Mediator is the one Kith checked', async () => {
    const { db, deps } = kithWorld()
    await provision(GM, deps)
    await expect(seat({ ...RILEY, gm: '999999999999999999' }, deps)).rejects.toThrow(
      'not the one Kith checked'
    )
    await expect(seat({ ...RILEY, gm: undefined as never }, deps)).rejects.toThrow(
      'not the one Kith checked'
    )
    const n = await db.prepare('select count(*) as n from memberships').first<{ n: number }>()
    expect(n?.n).toBe(1)
  })

  test('seats somebody without Discord as Kith names them, and finds them by a Discord attached since', async () => {
    const { db, deps } = kithWorld()
    const made = await provision({ ...GM, discordId: 'account:k-gm' }, deps)
    // Made ahead, tied to their Kith account, so their first Sign in with Kith lands in it.
    const gm = await db
      .prepare(
        "select account_id, discord_id, central_id from accounts where central_id = 'kith:k-gm'"
      )
      .first<{ account_id: string; discord_id: string | null }>()
    expect(gm?.discord_id).toBeNull()
    expect(await memberOf(db, made.gameId, gm?.account_id ?? '')).toEqual({ mediator: 1 })
    const riley = { ...RILEY, discordId: 'account:k-riley', gm: 'account:k-gm' }
    expect(await seat(riley, deps)).toEqual(made)
    const theirs = await db
      .prepare("select account_id from accounts where central_id = 'kith:k-riley'")
      .first<{ account_id: string }>()
    const rileyId = theirs?.account_id ?? ''
    expect(await memberOf(db, made.gameId, rileyId)).toEqual({ mediator: 0 })
    expect(await seated(db, deps.sql, riley)).toEqual({ seated: true, gm: 'account:k-gm' })
    // Named in the Game's roster by their sign-in, as anybody with Discord is.
    expect((await memberAccountNames(db, made.gameId)).find(m => m.person === rileyId)?.name).toBe(
      RILEY.name
    )
    // Riley attached Discord on Kith since: Kith names it beside their account.
    const attached = {
      ...riley,
      accountId: 'k-riley',
      discordId: undefined,
      attachedDiscord: RILEY.discordId
    }
    expect(await seated(db, deps.sql, attached)).toEqual({ seated: true, gm: 'account:k-gm' })
    expect(await seat(attached, deps)).toEqual(made)
    const n = await db.prepare('select count(*) as n from memberships').first<{ n: number }>()
    expect(n?.n).toBe(2)
    // The GM likewise: the same Game, not a second one.
    expect(await provision({ ...GM, accountId: 'k-gm' }, deps)).toEqual(made)
  })

  test('takes the Campaign Kith made for the table over one linked by hand', async () => {
    const { db, deps, call } = kithWorld()
    const made = await provision(GM, deps)
    const other = (await call('games.create', { name: 'Old' })) as string
    await db
      .prepare('insert into kith_links (game_id, kith_campaign_id, linked_at) values (?1, ?2, 0)')
      .bind(other, GM.kithCampaignId)
      .run()
    expect(await seat(RILEY, deps)).toEqual(made)
    const { person } = await callerOf(deps.sql, RILEY.discordId)
    expect(await memberOf(db, other, person)).toBeNull()
    expect(await seated(db, deps.sql, RILEY)).toEqual({ seated: true, gm: GM.discordId })
  })

  test('takes the Campaign Kith adopted for the table over one linked by hand', async () => {
    const { db, deps, call } = kithWorld()
    const me = { discordId: GM.discordId, person: 'a-me', accountId: 'a-me' }
    signedIn(db, { ...me, name: 'Morgan' })
    const own = (await call('games.create', { name: 'Mine' }, me)) as string
    await adopt({ discordId: GM.discordId, gameId: own, kithCampaignId: GM.kithCampaignId }, deps)
    const other = (await call('games.create', { name: 'Old' })) as string
    await db
      .prepare('insert into kith_links (game_id, kith_campaign_id, linked_at) values (?1, ?2, 0)')
      .bind(other, GM.kithCampaignId)
      .run()
    expect((await seat(RILEY, deps)).gameId).toBe(own)
    const { person } = await callerOf(deps.sql, RILEY.discordId)
    expect(await memberOf(db, other, person)).toBeNull()
  })

  test('seats nobody its Mediator took off, though their account goes, until they are back', async () => {
    const { db, deps, game } = kithWorld()
    const made = await provision(GM, deps)
    await seat(RILEY, deps)
    const me = await callerOf(deps.sql, GM.discordId)
    const riley = await callerOf(deps.sql, RILEY.discordId)
    await noteKithRemoval(db, made.gameId, RILEY.discordId, true)
    // A member stays seated even if a removal lingers (a clear that missed).
    expect(await seat(RILEY, deps)).toEqual(made)
    await game(made.gameId).dismiss(me.person, riley.person)
    await game(made.gameId).republish()
    await expect(seat(RILEY, deps)).rejects.toThrow('removed them')
    expect(await memberOf(db, made.gameId, riley.person)).toBeNull()
    db.sqlite.exec(`delete from accounts where account_id = '${riley.person}'`)
    await expect(seat(RILEY, deps)).rejects.toThrow('removed them')
  })

  test('tries again with the room’s own code when the shared copy trails a reset', async () => {
    const { db, deps } = kithWorld()
    const made = await provision(GM, deps)
    await db
      .prepare("insert into invites (code, game_id, created_at) values ('STALE', ?1, 0)")
      .bind(made.gameId)
      .run()
    expect(await seat(RILEY, deps)).toEqual(made)
    const { person } = await callerOf(deps.sql, RILEY.discordId)
    expect(await memberOf(db, made.gameId, person)).toEqual({ mediator: 0 })
  })

  describe('coming off the Kith table', () => {
    const riley = async () => {
      const w = kithWorld()
      const { gameId } = await provision(GM, w.deps)
      await seat(RILEY, w.deps)
      const me = await callerOf(w.deps.sql, GM.discordId)
      const { person } = await callerOf(w.deps.sql, RILEY.discordId)
      return { ...w, gameId, me, here: async () => (await memberOf(w.db, gameId, person)) !== null }
    }

    test('comes off here, with no removal kept', async () => {
      const w = await riley()
      const leftAt = Math.floor(Date.now() / 1000) + 5
      await expect(unseat({ ...RILEY, gm: '999', leftAt }, w.deps)).rejects.toThrow(
        'not the one Kith checked'
      )
      expect(await unseat({ ...RILEY, leftAt }, w.deps)).toEqual({})
      expect(await w.here()).toBe(false)
      expect(await w.db.prepare('select 1 from kith_seat_removals').first()).toBeNull()
      // Already off, or its Mediator: fine as they are.
      expect(await unseat({ ...RILEY, leftAt }, w.deps)).toEqual({})
      expect(await unseat({ ...RILEY, discordId: GM.discordId, leftAt }, w.deps)).toEqual({})
      expect(await memberOf(w.db, w.gameId, w.me.person)).toEqual({ mediator: 1 })
    })

    test('one who joined here since they left there stays', async () => {
      const w = await riley()
      await unseat({ ...RILEY, leftAt: Math.floor(Date.now() / 1000) - 60 }, w.deps)
      expect(await w.here()).toBe(true)
    })
  })
})
