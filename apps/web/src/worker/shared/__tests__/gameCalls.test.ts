import { describe, expect, test } from 'bun:test'
import { BOT_RELAY_POST_ROLL_PATH } from 'game-domain/botWire'
import { relayUrl } from 'kithtown/bot/relay'
import { fakeKith as kithAnswering } from 'kithtown/client/testing'
import type { CallDeps } from '../gameCalls'
import { gameCall, STARTED_ALREADY, setUpAfter } from '../gameCalls'
import { invitePreview } from '../games'
import { KITH_BOT, ORG, PLAYER, world } from './gameWorld'

/**
 * The Games calls over real Game room logic and the shared database in
 * memory: each room a `GameRoomLogic`, its shared rows written as the
 * Durable Object's publisher writes them.
 */

describe('the Campaigns calls', () => {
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
    expect([...notesOf(ORG.person)]).toEqual([gameId, fromTemplate])
    expect([...notesOf(PLAYER.person)]).toEqual([gameId])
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
      mayEdit: true,
      gmEdit: false
    })
    expect(await w.call('entities.locate', { kind: 'pilot', id: pilot })).toEqual({
      id: pilot,
      gameId,
      mayEdit: false,
      gmEdit: false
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

  test('a roll is kept in its Campaign, channel or none, with where it landed', async () => {
    const w = world()
    const { gameId, listed } = await starterGame(w)
    const pilot = listed.pilots[0]
    const post = (args: object) => w.call('channelBindings.postRoll', { gameId, ...args })
    await post({ roll: { ...roll, label: 'Reload' }, pilotId: pilot?._id })
    await post({ roll })
    await post({ roll: { tableName: 'No Such Table', rolls: [3] } })
    await post({ roll: { tableName: 'Core Mechanic', rolls: [0] } })
    const read = await w.game(gameId).act(ORG.person, 'changeLog.rolls', {})
    if (!read.ok) throw new Error(read.refusal)
    const [unknown, plain, pilots, ...none] = [...read.value.rolls].sort((a, b) =>
      a.what < b.what ? 1 : -1
    )
    expect(none).toEqual([])
    expect(pilots).toMatchObject({ what: 'Core Mechanic', dice: '17', who: 'Org' })
    expect([unknown, plain].map(one => one?.what)).toEqual(['Reload', 'No Such Table'])
    expect(unknown).toMatchObject({
      character: pilot?.body.callsign ?? pilot?.body.name,
      outcome: pilots?.outcome
    })
    expect(pilots?.outcome).not.toBe('')
    expect(pilots).not.toHaveProperty('character')
    expect(plain).toMatchObject({ dice: '3', outcome: '' })
  })

  test('a roll that could not be kept is still answered as ever', async () => {
    const w = world()
    const { gameId } = await starterGame(w)
    const game = (id: string) => ({
      act: async (...args: Parameters<ReturnType<typeof w.game>['act']>) => {
        if (args[1] === 'changeLog.appendChangeLog') throw new Error('storage reset')
        return w.game(id).act(...args)
      }
    })
    expect(
      await gameCall('channelBindings.postRoll', { gameId, roll }, ORG, {
        ...w.deps,
        game: game as never
      })
    ).toEqual({ ok: true, value: { kind: 'unbound' } })
  })

  test('only its Mediator links a Campaign to Kith.town, and one not there asks nobody how they hear', async () => {
    const w = world()
    const { gameId } = await starterGame(w)
    expect(await gameCall('kith.link', { gameId }, PLAYER, w.deps)).toEqual({
      ok: false,
      refusal: 'Only the Mediator can do that'
    })
    expect(await w.call('kith.hearing', { gameId }, PLAYER)).toBeNull()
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
      ownerDiscordId: ORG.discordId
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
              channelUrl: 'https://discord.com/channels/111111111111111111/222222222222222222'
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
  return { binding, writes }
}

const linkRow = (db: CallDeps['db'], gameId: string) =>
  db
    .prepare(
      `insert into kith_campaigns (id, kith_campaign_id, linked_at) values (?1, 'hollow', 1)
       on conflict (id) do update set kith_campaign_id = 'hollow', linked_at = 1`
    )
    .bind(gameId)
    .run()

/** The Game on Kith.town's `hollow`, and opened there by its Mediator, as one linked before copies was. */
async function link({ call, db }: Pick<ReturnType<typeof world>, 'call' | 'db'>, gameId: string) {
  await linkRow(db, gameId)
  return call('kith.table', { gameId })
}

/** What Kith is told is here of a Game with nobody in it but its Mediator. */
const sideHere = (gameId: string) => ({
  url: `https://salvageunion.io/campaigns/${gameId}`,
  takes: null,
  players: []
})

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

  test('a table linked is read by its Mediator and players', async () => {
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
    // The player reads it too.
    expect(await call('kith.table', { gameId }, PLAYER)).toMatchObject({ campaignId: 'hollow' })
  })

  test('a seated player answers the next session', async () => {
    const { call, db, gameId } = await linkedWorld()
    await link({ call, db }, gameId)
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
    const gm = ORG
    const kith = kithAnswering({ campaignId: 'salt', name: 'The Salt Road', gm: ORG.discordId })
    const w = world({ kith: kith.binding })
    await gameCall('kith.start', { link: true }, gm, w.deps)
    const unlisted = (gameId: string) => ({
      ...w.deps.game(gameId),
      republish: () => Promise.reject(new Error('D1 away'))
    })
    const args = { name: 'The Salt Road', campaignId: 'salt' }
    const away = { ...w.deps, game: unlisted as unknown as typeof w.deps.game }
    await expect(gameCall('games.create', args, gm, away)).rejects.toThrow('D1 away')
    const starter = { templateId: 'starter-set', campaignId: 'salt' }
    const deferred: Promise<unknown>[] = []
    const deps = {
      ...w.deps,
      waitUntil: (work: Promise<unknown>) => void deferred.push(work.catch(() => null))
    }
    expect(await gameCall('templates.createGame', starter, gm, deps)).toEqual({
      ok: false,
      refusal: STARTED_ALREADY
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
    expect(await gameCall('games.create', args, gm, deps)).toEqual({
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

  test('a Campaign taken off Kith.town stays off', async () => {
    const { call, db, gameId } = await linkedWorld()
    await link({ call, db }, gameId)
    await db
      .prepare(
        "update kith_campaigns set kith_campaign_id = null, taken_off = 'hollow' where id = ?1"
      )
      .bind(gameId)
      .run()
    expect(await call('kith.table', { gameId })).toEqual({
      campaignId: null,
      table: null,
      off: true
    })
  })

  test('without the binding the Campaign reads as linked, with no table to show', async () => {
    const w = world()
    const gameId = (await w.call('games.create', { name: 'Quiet', mediator: true })) as string
    await linkRow(w.db, gameId)
    expect(await w.call('kith.table', { gameId })).toEqual({
      campaignId: 'hollow',
      table: null,
      why: 'away'
    })
  })
})
