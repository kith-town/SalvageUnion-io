import { describe, expect, test } from 'bun:test'
import { fakeKith } from 'kithtown/client/testing'
import type { GameRoomStub } from '../../roomStubs'
import { gameCall } from '../gameCalls'
import { setUpAfter } from '../kith'
import { renamed } from '../kithChange'
import { payHandBacks } from '../kithHandBack'
import { seated } from '../kithSite'
import { signedIn, testDb } from './d1'

/** A Campaign's name and GM, which Kith.town holds (kith.md §11): made-up people throughout. */

const GM = '111111111111111111'
const PLAYER = '222222222222222222'
const OTHER = '333333333333333333'
/** Signed in here some other way, so Kith.town has no name for them. */
const LOCAL = 'a-local'
const WHO = { discordId: GM, person: 'a-gm', accountId: 'a-gm' }

function world({ linked = true }: { linked?: boolean } = {}) {
  const db = testDb()
  signedIn(
    db,
    { accountId: 'a-gm', discordId: GM, name: 'Gale' },
    { accountId: 'a-player', discordId: PLAYER, name: 'Rosa' },
    { accountId: 'a-other', discordId: OTHER, name: 'Sam' }
  )
  db.sqlite.exec(`
    insert into games (game_id, name, mediated_by, updated_at) values ('g1', 'Rust', 'Gale', 1), ('g2', 'Other', 'Gale', 1);
    insert into memberships (game_id, discord_id, mediator) values
      ('g1', 'a-gm', 1), ('g1', 'a-player', 0), ('g2', 'a-gm', 1);
  `)
  if (linked)
    db.sqlite.exec(
      "insert into kith_links (game_id, kith_campaign_id, linked_at) values ('g1', 'k1', 1)"
    )
  /** What happened, in order: Kith asked, then the room's own act. */
  const log: unknown[] = []
  /** `runs`: who may change the campaign there, which is asked with nothing to change. */
  const kith = { outcome: 'changed', status: 200, runs: [GM] }
  const members = [
    { userId: 'a-gm', mediator: true },
    { userId: 'a-player', mediator: false },
    { userId: 'a-other', mediator: false },
    { userId: LOCAL, mediator: false }
  ]
  const deps = {
    db,
    kith: {
      fetch: async (request: Request) => {
        // Read back after a rename: nothing to see.
        if (request.method === 'GET') return Response.json({ code: 'not_found' }, { status: 404 })
        log.push([
          new URL(request.url).pathname,
          request.headers.get('kith-viewer'),
          await request.json()
        ])
        return Response.json({ outcome: kith.outcome }, { status: kith.status })
      }
    } as { fetch: (request: Request) => Promise<Response> },
    game: (gameId: string) =>
      ({
        act: async (actor: string, name: string, args: unknown) => {
          if (name === 'members')
            return { ok: true, value: members.some(m => m.userId === actor) ? members : [] }
          log.push([name, gameId, args])
          const { name: named } = args as { name?: string }
          if (name === 'setMediator')
            db.sqlite
              .query('update memberships set mediator = (discord_id = ?) where game_id = ?')
              .run((args as { userId: string }).userId, gameId)
          if (named !== undefined)
            db.sqlite.query('update games set name = ? where game_id = ?').run(named.trim(), gameId)
          return { ok: true, value: null }
        },
        renamed: async (name: string) => void log.push(['renamed', gameId, name]),
        republish: async () => ({ sheets: 0, homebrew: 0 })
      }) as unknown as GameRoomStub
  }
  // Whether somebody runs it is answered here, unlogged, whatever a test puts in Kith's place.
  let { fetch } = deps.kith
  Object.defineProperty(deps.kith, 'fetch', {
    get: () => {
      const answer = fetch
      return async (request: Request) => {
        const asked = request.method === 'GET' ? {} : ((await request.clone().json()) as object)
        if (!('campaignId' in asked) || 'name' in asked || 'gm' in asked) return answer(request)
        const runs = kith.runs.includes(request.headers.get('kith-viewer') ?? '')
        return Response.json({ outcome: runs ? 'changed' : 'none' })
      }
    },
    set: (next: typeof fetch) => {
      fetch = next
    }
  })
  const rename = (name: string, who = WHO) =>
    gameCall('games.update', { gameId: 'g1', name }, who, deps as never)
  const handOver = (userId: string) =>
    gameCall('games.setMediator', { gameId: 'g1', userId, mediator: true }, WHO, deps as never)
  return { db, deps, log, kith, rename, handOver }
}

const PATH = '/v1/site-campaign-changed'
const acts = (log: unknown[]) => log.filter(line => (line as unknown[])[0] !== PATH)

describe('a change made here', () => {
  test('Kith.town takes a new name before the Campaign does', async () => {
    const { log, rename } = world()
    expect(await rename(' Iron Coast ')).toMatchObject({ ok: true })
    expect(log).toEqual([
      [PATH, GM, { siteCampaignId: 'g1', campaignId: 'k1', name: 'Iron Coast' }],
      ['updateSettings', 'g1', { name: ' Iron Coast ' }]
    ])
  })

  test('a newer name given on Kith.town meanwhile stands', async () => {
    const { log, deps, rename } = world()
    const { fetch } = deps.kith
    const there = fakeKith({ campaignId: 'k1', name: 'Iron Crown', gm: GM })
    deps.kith.fetch = async request =>
      request.method === 'GET' ? there.binding.fetch(request) : fetch(request)
    expect(await rename('Iron Coast')).toMatchObject({ ok: true })
    expect(log.at(-1)).toEqual(['renamed', 'g1', 'Iron Crown'])
  })

  test.each([
    [403, true],
    [429, false],
    [500, false]
  ])('one not linked, answered %i, is renamed alone: %p', async (status, ok) => {
    const { log, kith, rename } = world({ linked: false })
    kith.status = status
    expect(await rename('Iron Coast')).toMatchObject({ ok })
    expect(acts(log)).toHaveLength(ok ? 1 : 0)
  })

  test('a hand-over names the new GM as Kith.town knows them', async () => {
    const { log, handOver } = world()
    expect(await handOver('a-player')).toMatchObject({ ok: true })
    expect(log).toEqual([
      [PATH, GM, { siteCampaignId: 'g1', campaignId: 'k1', gm: PLAYER }],
      ['setMediator', 'g1', { userId: 'a-player', mediator: true }]
    ])
  })

  test('one not linked yet asks too, and changes alone when Kith.town has none', async () => {
    const { log, kith, rename } = world({ linked: false })
    kith.outcome = 'none'
    expect(await rename('Iron Coast')).toMatchObject({ ok: true })
    // Said again after: Kith may have made its side meanwhile, under the old name.
    const said = [PATH, GM, { siteCampaignId: 'g1', name: 'Iron Coast' }]
    expect(log).toEqual([said, ['updateSettings', 'g1', { name: 'Iron Coast' }], said])
  })

  test.each([
    ['unknown-gm', 200, 'sign in to Kith.town first'],
    ['elsewhere', 200, 'another game site'],
    ['later', 200, 'again in a moment'],
    ['changed', 400, 'wouldn’t take this'],
    ['changed', 500, 'again in a moment']
  ])('changes nothing here when Kith.town answers %s (%i)', async (outcome, status, words) => {
    const { log, kith, handOver } = world()
    Object.assign(kith, { outcome, status })
    expect(await handOver('a-player')).toEqual({
      ok: false,
      refusal: expect.stringContaining(words)
    })
    expect(acts(log)).toEqual([])
  })

  test('a hand-over Kith.town made without saying so in time is made here too', async () => {
    const { log, deps, kith, handOver } = world()
    const { fetch } = deps.kith
    const there = fakeKith({ campaignId: 'k1', gm: PLAYER, players: [GM] })
    let asked = 0
    deps.kith.fetch = async request => {
      // Rosa runs it there now.
      if (request.method === 'GET') return there.binding.fetch(request)
      if (++asked > 1) return Response.json({ outcome: 'none' })
      await fetch(request)
      kith.runs = [PLAYER]
      throw new Error('timed out')
    }
    expect(await handOver('a-player')).toMatchObject({ ok: true })
    expect(acts(log)).toHaveLength(1)
  })

  test.each([
    [
      'somebody else in it runs it on Kith.town',
      fakeKith({ campaignId: 'k1', gm: OTHER, players: [GM] }),
      false
    ],
    ['its GM on Kith.town left it', fakeKith({ campaignId: 'k1', gm: '3', players: [GM] }), true],
    ['its Kith.town campaign is gone', fakeKith({ campaignId: 'another' }), true]
  ])('answered `none` as %s, a hand-over is made here: %p', async (_, there, ok) => {
    const { log, deps, kith, handOver } = world()
    kith.runs = [ok ? '3' : OTHER]
    deps.kith.fetch = async request =>
      request.method === 'GET' ? there.binding.fetch(request) : Response.json({ outcome: 'none' })
    expect(await handOver('a-player')).toMatchObject({ ok })
    expect(acts(log)).toHaveLength(ok ? 1 : 0)
  })

  test('nor is a rename, when somebody else runs it on Kith.town', async () => {
    const { log, deps, kith, rename } = world()
    kith.runs = ['3']
    const there = fakeKith({ campaignId: 'k1', gm: '3', players: [GM] })
    deps.kith.fetch = async request =>
      request.method === 'GET' ? there.binding.fetch(request) : Response.json({ outcome: 'none' })
    expect(await rename('Iron Coast')).toMatchObject({ ok: false })
    expect(acts(log)).toEqual([])
  })

  test('linked while Kith.town is asked, it is asked again by its id there', async () => {
    const { db, log, deps, rename } = world({ linked: false })
    const { fetch } = deps.kith
    deps.kith.fetch = async request => {
      const answer = await fetch(request)
      if (log.length > 1) return answer
      db.sqlite.exec("insert into kith_links values ('g1', 'k1', 1)")
      return Response.json({ outcome: 'none' })
    }
    expect(await rename('Iron Coast')).toMatchObject({ ok: true })
    expect(log[1]).toEqual([
      PATH,
      GM,
      { siteCampaignId: 'g1', campaignId: 'k1', name: 'Iron Coast' }
    ])
  })

  test.each([
    ['who runs it there', PLAYER, true],
    ['nobody while its GM is in it', GM, false]
  ])('a Mediator Kith.town cannot name hands it only to %s', async (_, gm, ok) => {
    const { log, deps, kith } = world()
    kith.runs = [gm]
    deps.kith.fetch = fakeKith({ campaignId: 'k1', gm, players: [PLAYER] }).binding.fetch as never
    const args = { gameId: 'g1', userId: 'a-player', mediator: true }
    const who = { ...WHO, discordId: 'a-gm' }
    expect(await gameCall('games.setMediator', args, who, deps as never)).toMatchObject({ ok })
    expect(log).toHaveLength(ok ? 1 : 0)
  })

  test('a hand-over Kith.town made without ever saying so is made here too', async () => {
    const { log, deps, kith, handOver } = world()
    deps.kith.fetch = async () => {
      kith.runs = [PLAYER]
      throw new Error('timed out')
    }
    expect(await handOver('a-player')).toMatchObject({ ok: true })
    expect(acts(log)).toHaveLength(1)
  })

  test('somebody who only manages its circle is not taken for its GM', async () => {
    const { log, deps, kith, handOver } = world()
    kith.runs = [OTHER]
    const there = fakeKith({ campaignId: 'k1', gm: PLAYER, players: [GM, OTHER] })
    deps.kith.fetch = async request =>
      request.method === 'GET' ? there.binding.fetch(request) : Response.json({ outcome: 'none' })
    expect(await handOver('a-player')).toMatchObject({ ok: false })
    expect(acts(log)).toEqual([])
  })

  test('made here though its shared rows failed, Kith.town still hears of it', async () => {
    const { log, deps, kith, handOver } = world({ linked: false })
    kith.outcome = 'none'
    const { game } = deps
    let tries = 0
    deps.game = id => {
      const republish = async () => {
        if (++tries === 1) throw new Error('d1 away')
      }
      return { ...game(id), republish } as unknown as GameRoomStub
    }
    await expect(handOver('a-player')).rejects.toThrow('d1 away')
    expect(log.at(-1)).toEqual([PATH, GM, { siteCampaignId: 'g1', gm: PLAYER }])
  })

  test('refused here, who ran it on Kith.town already keeps it', async () => {
    const { log, deps, kith, handOver } = world()
    kith.runs = [PLAYER]
    let asked = 0
    const there = fakeKith({ campaignId: 'k1', gm: PLAYER, players: [GM] })
    deps.kith.fetch = async request => {
      if (request.method === 'GET') return there.binding.fetch(request)
      if (++asked === 1) throw new Error('timed out')
      return Response.json({ outcome: 'none' })
    }
    const { game } = deps
    deps.game = id => {
      const room = game(id)
      return {
        ...room,
        act: async (...call: Parameters<GameRoomStub['act']>) =>
          call[1] === 'setMediator' ? { ok: false, refusal: 'They left.' } : room.act(...call)
      } as unknown as GameRoomStub
    }
    expect(await handOver('a-player')).toMatchObject({ ok: false })
    expect(asked).toBe(2)
    expect(acts(log)).toEqual([])
  })

  test('a rename is asked once: a newer one may have been made before a second try', async () => {
    const { log, kith, rename } = world()
    kith.status = 500
    expect(await rename('Iron Coast')).toMatchObject({ ok: false })
    expect(log).toHaveLength(1)
  })

  /** The room refuses the hand-over, `mediator` running the Game by then. */
  const refusing = (w: ReturnType<typeof world>, mediator: string) => {
    const { game } = w.deps
    w.db.sqlite.exec("insert into memberships values ('g1', 'a-other', 0, 0)")
    w.deps.game = id => {
      const room = game(id)
      return {
        ...room,
        act: async (...call: Parameters<GameRoomStub['act']>) => {
          if (call[1] !== 'setMediator') return room.act(...call)
          w.db.sqlite
            .query("update memberships set mediator = (discord_id = ?) where game_id = 'g1'")
            .run(mediator)
          return { ok: false, refusal: 'Only the Mediator.' }
        }
      } as unknown as GameRoomStub
    }
  }
  const owed = (w: ReturnType<typeof world>) =>
    w.db.sqlite.query('select game_id, discord_id from kith_hand_backs').all()

  test('a second press of a hand-over that landed takes nothing back', async () => {
    const w = world()
    refusing(w, 'a-player')
    expect(await w.handOver('a-player')).toMatchObject({ ok: false })
    expect(w.log).toHaveLength(1)
    expect(owed(w)).toEqual([])
  })

  test('beaten by another hand-over at once, Kith.town gets the GM the Campaign has', async () => {
    const w = world()
    refusing(w, 'a-other')
    expect(await w.handOver('a-player')).toMatchObject({ ok: false })
    const back = { siteCampaignId: 'g1', campaignId: 'k1', gm: OTHER }
    expect(w.log.at(-1)).toEqual([PATH, PLAYER, back])
  })

  test('one Kith.town may still make after no answer is handed back by the hourly run', async () => {
    const w = world()
    const { fetch } = w.deps.kith
    w.deps.kith.fetch = async () => {
      throw new Error('timed out')
    }
    expect(await w.handOver('a-player')).toMatchObject({ ok: false })
    expect(acts(w.log)).toEqual([])
    w.deps.kith.fetch = fetch
    // Left alone by the run while it may still land.
    await payHandBacks(w.deps)
    expect(w.log).toEqual([])
    // Another campaign since: the one handed over is asked about.
    w.db.sqlite.exec("update kith_links set kith_campaign_id = 'k2'")
    await payHandBacks(w.deps, Date.now() + 120_000)
    const back = { siteCampaignId: 'g1', campaignId: 'k1', gm: GM }
    expect(w.log).toEqual([[PATH, PLAYER, back]])
    expect(owed(w)).toEqual([])
  })

  test('a hand-over Kith.town makes late is handed back, though a change came between', async () => {
    const w = world()
    const { fetch } = w.deps.kith
    w.deps.kith.fetch = async () => {
      throw new Error('timed out')
    }
    await w.handOver('a-player')
    w.deps.kith.fetch = async request => {
      await fetch(request)
      const theirs = request.headers.get('kith-viewer') === PLAYER
      return Response.json({ outcome: theirs ? 'none' : 'changed' })
    }
    expect(await w.rename('Iron Coast')).toMatchObject({ ok: true })
    expect(owed(w)).toHaveLength(1)
    w.deps.kith.fetch = fetch
    await payHandBacks(w.deps, Date.now() + 120_000)
    expect(w.log.at(-1)).toEqual([PATH, PLAYER, { siteCampaignId: 'g1', campaignId: 'k1', gm: GM }])
  })

  test('one Kith.town made without its answer coming is made here, its circle’s owner in it too', async () => {
    const { log, deps, kith, handOver } = world()
    kith.runs = [GM, OTHER]
    let asked = 0
    const there = fakeKith({ campaignId: 'k1', gm: PLAYER, players: [GM, OTHER] })
    deps.kith.fetch = async request => {
      if (request.method === 'GET') return there.binding.fetch(request)
      if (++asked > 1) return Response.json({ outcome: 'none' })
      kith.runs = [PLAYER, OTHER]
      throw new Error('timed out')
    }
    expect(await handOver('a-player')).toMatchObject({ ok: true })
    expect(acts(log)).toHaveLength(1)
  })

  test('a name owed is over once a newer one is taken', async () => {
    const w = world()
    w.db.sqlite.exec("insert into kith_names_owed values ('g1', 'Older')")
    expect(await w.rename('Iron Coast')).toMatchObject({ ok: true })
    expect(w.db.sqlite.query('select * from kith_names_owed').all()).toEqual([])
  })

  test('kept from a Mediator Kith.town can’t name, it says to sign in there', async () => {
    const w = world()
    refusing(w, 'a-gm')
    const { fetch } = w.deps.kith
    w.deps.kith.fetch = async request => {
      const { gm } = (await request.clone().json()) as { gm?: string }
      return gm === GM ? Response.json({ outcome: 'unknown-gm' }) : fetch(request)
    }
    expect(await w.handOver('a-player')).toMatchObject({ ok: false })
    expect(owed(w)).toHaveLength(1)
    expect(await w.handOver('a-other')).toEqual({
      ok: false,
      refusal: expect.stringContaining('sign in to Kith.town first')
    })
  })

  test('with nobody Kith.town can be asked as, a rename says to sign in there', async () => {
    const { log, deps, rename } = world()
    const { game } = deps
    deps.game = id =>
      ({
        ...game(id),
        act: async () => ({ ok: true, value: [{ userId: LOCAL, mediator: true }] })
      }) as unknown as GameRoomStub
    expect(
      await rename('Iron Coast', { discordId: LOCAL, person: LOCAL, accountId: LOCAL })
    ).toEqual({
      ok: false,
      refusal: expect.stringContaining('sign in there first')
    })
    expect(log).toEqual([])
  })

  test('of two Mediators, the one who asked is given it back by the hourly run', async () => {
    const w = world()
    // Before the one-GM rule: ahead of who asked in every read.
    w.db.sqlite.exec(
      "insert into memberships (game_id, discord_id, mediator) values ('g1', 'a-a-first', 1), ('g1', 'a-other', 1)"
    )
    signedIn(w.db, { accountId: 'a-a-first', discordId: '444444444444444444', name: 'Ann' })
    w.db.sqlite.exec(
      "insert into kith_hand_backs (game_id, kith_campaign_id, discord_id, asked_by, owed_at, free_at) values ('g1', 'k1', 'a-player', 'a-gm', 50, 0)"
    )
    await payHandBacks(w.deps, Date.now() + 120_000)
    expect(w.log).toEqual([[PATH, PLAYER, { siteCampaignId: 'g1', campaignId: 'k1', gm: GM }]])
    expect(owed(w)).toEqual([])
  })

  test('hand-backs that can’t be settled yet hold up no other', async () => {
    const w = world()
    for (let n = 0; n < 21; n++)
      w.db.sqlite.exec(`insert into games (game_id, name, updated_at) values ('x${n}', 'X', 1);
        insert into memberships (game_id, discord_id, mediator) values ('x${n}', '${LOCAL}', 1);
        insert into kith_hand_backs (game_id, discord_id, owed_at, free_at)
          values ('x${n}', 'a-player', ${n}, 0)`)
    w.db.sqlite.exec(
      "insert into kith_hand_backs (game_id, kith_campaign_id, discord_id, owed_at, free_at) values ('g1', 'k1', 'a-player', 50, 0)"
    )
    const later = Date.now() + 120_000
    await payHandBacks(w.deps, later)
    await payHandBacks(w.deps, later + 3_600_000)
    expect(owed(w)).toHaveLength(21)
    expect(w.log).toHaveLength(1)
  })

  test('its circle’s owner hands back nothing they were never given', async () => {
    const w = world()
    w.kith.runs = [GM, PLAYER]
    const { fetch } = w.deps.kith
    w.deps.kith.fetch = async () => {
      throw new Error('timed out')
    }
    expect(await w.handOver('a-player')).toMatchObject({ ok: false })
    expect(owed(w)).toHaveLength(1)
    w.deps.kith.fetch = fetch
    await payHandBacks(w.deps, Date.now() + 120_000)
    expect(w.log).toEqual([])
    expect(owed(w)).toEqual([])
  })

  test('a rename the Campaign refuses owes Kith.town no name', async () => {
    const w = world({ linked: false })
    w.kith.outcome = 'none'
    const { game } = w.deps
    w.deps.game = id => {
      const room = game(id)
      return {
        ...room,
        act: async (...call: Parameters<GameRoomStub['act']>) =>
          call[1] === 'updateSettings' ? { ok: false, refusal: 'Too long.' } : room.act(...call)
      } as unknown as GameRoomStub
    }
    expect(await w.rename('Iron Coast')).toMatchObject({ ok: false })
    expect(w.db.sqlite.query('select * from kith_names_owed').all()).toEqual([])
  })

  test('after no answer, the next change settles it first', async () => {
    const w = world()
    const { fetch } = w.deps.kith
    w.deps.kith.fetch = async () => {
      throw new Error('timed out')
    }
    await w.handOver('a-player')
    w.deps.kith.fetch = fetch
    expect(await w.rename('Iron Coast')).toMatchObject({ ok: true })
    expect(w.log.slice(0, 2)).toEqual([
      [PATH, PLAYER, { siteCampaignId: 'g1', campaignId: 'k1', gm: GM }],
      [PATH, GM, { siteCampaignId: 'g1', campaignId: 'k1', name: 'Iron Coast' }]
    ])
  })

  test('handed to its circle’s owner, it is refused while another runs it there', async () => {
    const { log, deps, kith, handOver } = world()
    kith.runs = [PLAYER, OTHER]
    const there = fakeKith({ campaignId: 'k1', gm: OTHER, players: [GM, PLAYER] })
    deps.kith.fetch = async request =>
      request.method === 'GET' ? there.binding.fetch(request) : Response.json({ outcome: 'none' })
    expect(await handOver('a-player')).toMatchObject({ ok: false })
    expect(acts(log)).toEqual([])
  })

  test('one Kith.town never took back is owed, and paid by the hourly run', async () => {
    const w = world()
    refusing(w, 'a-gm')
    const { fetch } = w.deps.kith
    let asked = 0
    w.deps.kith.fetch = async request => {
      if (++asked > 1) throw new Error('away')
      return fetch(request)
    }
    expect(await w.handOver('a-player')).toMatchObject({ ok: false })
    expect(owed(w)).toEqual([{ game_id: 'g1', discord_id: 'a-player' }])
    w.deps.kith.fetch = fetch
    await payHandBacks(w.deps, Date.now() + 120_000)
    const back = { siteCampaignId: 'g1', campaignId: 'k1', gm: GM }
    expect(w.log.at(-1)).toEqual([PATH, PLAYER, back])
    expect(owed(w)).toEqual([])
  })

  test('renamed while Kith.town was making its side, the new name follows', async () => {
    const { db, deps } = world({ linked: false })
    const asked: unknown[] = []
    deps.kith.fetch = async request => {
      asked.push(await request.json())
      db.sqlite.exec("update games set name = 'Iron Coast' where game_id = 'g1'")
      return Response.json({ campaignId: 'k1', outcome: 'changed' }, { status: 201 })
    }
    const made = { name: 'games.create', args: { name: 'Rust' }, answer: { ok: true, value: 'g1' } }
    await setUpAfter(deps, WHO, made)
    expect(asked).toEqual([
      { siteCampaignId: 'g1', name: 'Rust' },
      { siteCampaignId: 'g1', campaignId: 'k1', name: 'Iron Coast' }
    ])
  })

  test('handed over while Kith.town was making its side, Kith.town hears of the new GM', async () => {
    const { db, deps } = world({ linked: false })
    const asked: unknown[] = []
    deps.kith.fetch = async request => {
      asked.push(await request.json())
      db.sqlite.exec(
        "update memberships set mediator = (discord_id = 'a-player') where game_id = 'g1'"
      )
      return Response.json({ campaignId: 'k1', outcome: 'changed' }, { status: 201 })
    }
    const made = { name: 'games.create', args: { name: 'Rust' }, answer: { ok: true, value: 'g1' } }
    await setUpAfter(deps, WHO, made)
    expect(asked[1]).toEqual({ siteCampaignId: 'g1', campaignId: 'k1', gm: PLAYER })
  })

  test('Kith.town cannot take the new GM: it still hears of the new name', async () => {
    const { db, deps } = world({ linked: false })
    const asked: { gm?: string }[] = []
    deps.kith.fetch = async request => {
      asked.push((await request.json()) as { gm?: string })
      db.sqlite.exec(`update games set name = 'Iron Coast' where game_id = 'g1';
        update memberships set mediator = (discord_id = 'a-player') where game_id = 'g1'`)
      const outcome = asked.at(-1)?.gm === undefined ? 'changed' : 'unknown-gm'
      return Response.json({ campaignId: 'k1', outcome }, { status: 201 })
    }
    const made = { name: 'games.create', args: { name: 'Rust' }, answer: { ok: true, value: 'g1' } }
    await setUpAfter(deps, WHO, made)
    expect(asked.slice(1)).toEqual([
      { siteCampaignId: 'g1', campaignId: 'k1', name: 'Iron Coast', gm: PLAYER },
      { siteCampaignId: 'g1', campaignId: 'k1', name: 'Iron Coast' }
    ] as never)
  })

  test('a second ask answered `later` as the first one landed is made here too', async () => {
    const { log, deps, kith, handOver } = world()
    let asked = 0
    deps.kith.fetch = async () => {
      if (++asked > 1) return Response.json({ outcome: 'later' })
      kith.runs = [PLAYER]
      throw new Error('timed out')
    }
    expect(await handOver('a-player')).toMatchObject({ ok: true })
    expect(acts(log)).toHaveLength(1)
  })

  test('handed over before Kith.town has a campaign for it, it is said again after', async () => {
    const { log, kith, handOver } = world({ linked: false })
    kith.outcome = 'none'
    expect(await handOver('a-player')).toMatchObject({ ok: true })
    const [asked, act, said] = log as [unknown[], unknown[], unknown[]]
    expect(asked[2]).toEqual({ siteCampaignId: 'g1', gm: PLAYER })
    expect(act[0]).toBe('setMediator')
    expect(said[2]).toEqual({ siteCampaignId: 'g1', gm: PLAYER })
  })

  test('not linked, a hand-over whose answer was lost is taken back when refused here', async () => {
    const { log, deps, handOver } = world({ linked: false })
    let asked = 0
    const { fetch } = deps.kith
    deps.kith.fetch = async request => {
      asked++
      if (asked === 1) throw new Error('timed out')
      const answer = await fetch(request)
      return asked === 2 ? Response.json({ outcome: 'none' }) : answer
    }
    const { game } = deps
    deps.game = id => {
      const room = game(id)
      return {
        ...room,
        act: async (...call: Parameters<GameRoomStub['act']>) =>
          call[1] === 'setMediator' ? { ok: false, refusal: 'They left.' } : room.act(...call)
      } as unknown as GameRoomStub
    }
    expect(await handOver('a-player')).toMatchObject({ ok: false })
    expect(log.at(-1)).toEqual([PATH, PLAYER, { siteCampaignId: 'g1', gm: GM }])
  })

  test('refused here while Kith.town may still be making it, it is handed back once linked', async () => {
    const { db, log, deps, kith, handOver } = world({ linked: false })
    let asked = 0
    const { fetch } = deps.kith
    deps.kith.fetch = async request => {
      if (++asked === 1) throw new Error('timed out')
      return fetch(request)
    }
    const { game } = deps
    deps.game = id => {
      const room = game(id)
      return {
        ...room,
        act: async (...call: Parameters<GameRoomStub['act']>) =>
          call[1] === 'setMediator' ? { ok: false, refusal: 'They left.' } : room.act(...call)
      } as unknown as GameRoomStub
    }
    kith.outcome = 'none'
    expect(await handOver('a-player')).toMatchObject({ ok: false })
    const owed = () => db.sqlite.query('select kith_campaign_id as k from kith_hand_backs').all()
    expect(owed()).toEqual([{ k: null }])
    db.sqlite.exec("insert into kith_links values ('g1', 'k1', 1)")
    kith.outcome = 'changed'
    await payHandBacks(deps as never, Date.now() + 120_000)
    expect(log.at(-1)).toEqual([PATH, PLAYER, { siteCampaignId: 'g1', campaignId: 'k1', gm: GM }])
    expect(owed()).toEqual([])
  })

  test('one Kith.town asked for and never finished linking is linked, then handed over there', async () => {
    const { db, log, handOver } = world({ linked: false })
    db.sqlite.exec("insert into kith_provisions values ('a-gm', 'k1', 'g1', 1, null)")
    expect(await handOver('a-player')).toMatchObject({ ok: true })
    expect(log[0]).toEqual([PATH, GM, { siteCampaignId: 'g1', campaignId: 'k1', gm: PLAYER }])
    expect(db.sqlite.query('select kith_campaign_id as k from kith_links').all()).toEqual([
      { k: 'k1' }
    ])
  })

  test('a hand-over the Campaign then refuses is handed back on Kith.town', async () => {
    const { log, deps, handOver } = world()
    const { game } = deps
    const { fetch } = deps.kith
    let asked = 0
    // The first hand-back is lost: it is tried again.
    deps.kith.fetch = async request => {
      if (++asked === 2) throw new Error('timed out')
      return fetch(request)
    }
    deps.game = id => {
      const room = game(id)
      return {
        ...room,
        act: async (...call: Parameters<GameRoomStub['act']>) =>
          call[1] === 'setMediator' ? { ok: false, refusal: 'They left.' } : room.act(...call)
      } as unknown as GameRoomStub
    }
    expect(await handOver('a-player')).toEqual({ ok: false, refusal: 'They left.' })
    expect(log).toEqual([
      [PATH, GM, { siteCampaignId: 'g1', campaignId: 'k1', gm: PLAYER }],
      [PATH, PLAYER, { siteCampaignId: 'g1', campaignId: 'k1', gm: GM }]
    ])
  })

  test('a hand-over whose room was away is handed back once it answers', async () => {
    const { log, deps, handOver } = world()
    const { game } = deps
    let away = 0
    const { fetch } = deps.kith
    let asked = 0
    // The first hand-back is lost: it is tried again.
    deps.kith.fetch = async request => {
      if (++asked === 2) throw new Error('timed out')
      return fetch(request)
    }
    deps.game = id => {
      const room = game(id)
      return {
        ...room,
        act: async (...call: Parameters<GameRoomStub['act']>) => {
          if (call[1] === 'setMediator') away = 1
          else if (away-- > 0) throw new Error('room reset')
          if (call[1] === 'setMediator') throw new Error('room reset')
          return room.act(...call)
        }
      } as unknown as GameRoomStub
    }
    await expect(handOver('a-player')).rejects.toThrow('room reset')
    expect(log).toEqual([
      [PATH, GM, { siteCampaignId: 'g1', campaignId: 'k1', gm: PLAYER }],
      [PATH, PLAYER, { siteCampaignId: 'g1', campaignId: 'k1', gm: GM }]
    ])
  })

  test('a Campaign on Kith.town is not handed to somebody it cannot name; one that is not, is', async () => {
    const on = world()
    on.deps.kith.fetch = fakeKith({ campaignId: 'k1', gm: GM }).binding.fetch as never
    expect(await on.handOver(LOCAL)).toMatchObject({ ok: false })
    expect(on.log).toEqual([])
    // Not linked yet, Kith.town may have one waiting for it.
    const waiting = world({ linked: false })
    expect(await waiting.handOver(LOCAL)).toMatchObject({ ok: false })
    expect(waiting.log).toEqual([[PATH, GM, { siteCampaignId: 'g1' }]])
    const alone = world({ linked: false })
    alone.kith.outcome = 'none'
    expect(await alone.handOver(LOCAL)).toMatchObject({ ok: true })
    expect(acts(alone.log)).toEqual([['setMediator', 'g1', { userId: LOCAL, mediator: true }]])
  })

  test('two of their Campaigns on one Kith.town campaign: neither is handed over', async () => {
    const { db, deps, log, handOver } = world()
    const { fetch } = deps.kith
    const there = fakeKith({ campaignId: 'k1', gm: GM, players: [PLAYER] })
    deps.kith.fetch = async request =>
      request.method === 'GET' ? there.binding.fetch(request) : fetch(request)
    db.sqlite.exec(
      "insert into kith_links (game_id, kith_campaign_id, linked_at) values ('g2', 'k1', 2)"
    )
    expect(await handOver('a-player')).toEqual({
      ok: false,
      refusal: expect.stringContaining('shares this one’s Kith.town campaign')
    })
    expect(log).toEqual([])
    db.sqlite.exec("update memberships set discord_id = 'a-player' where game_id = 'g2'")
    expect(await handOver('a-player')).toEqual({
      ok: false,
      refusal: expect.stringContaining('They run another Campaign')
    })
    expect(log).toEqual([])
    // Kith hears that there are several, not that it has no GM here.
    expect(
      await seated(db, undefined as never, { discordId: PLAYER, kithCampaignId: 'k1' } as never)
    ).toEqual({ seated: false, gm: null, several: true })
    // Gone from Kith, it holds nobody up.
    deps.kith.fetch = fetch
    expect(await handOver('a-player')).toMatchObject({ ok: true })
  })

  test('what the Campaign itself refuses is never sent', async () => {
    const { log, deps, rename } = world()
    expect(await rename('  ')).toEqual({ ok: false, refusal: 'A Campaign needs a name' })
    const long = { gameId: 'g1', name: 'Iron Coast', description: 'd'.repeat(10_000) }
    expect(await gameCall('games.update', long, WHO, deps as never)).toMatchObject({ ok: false })
    const player = { discordId: PLAYER, person: 'a-player', accountId: 'a-player' }
    await rename('Mine now', player)
    await gameCall('games.update', { gameId: 'g1', description: 'Dust.' }, WHO, deps as never)
    await gameCall(
      'games.setMediator',
      { gameId: 'g1', userId: 'a-gm', mediator: true },
      WHO,
      deps as never
    )
    expect(log).toHaveLength(acts(log).length)
  })

  test('one taken off Kith.town for good stays its own', async () => {
    const { db, log, rename } = world({ linked: false })
    db.sqlite.exec("insert into kith_unlinked (game_id, unlinked_at) values ('g1', 1)")
    expect(await rename('Iron Coast')).toMatchObject({ ok: true })
    expect(log).toHaveLength(acts(log).length)
  })
})

describe('a campaign renamed on Kith.town', () => {
  test('renames every Campaign linked to it, and no other', async () => {
    const { deps, log } = world()
    expect(await renamed(deps, { kithCampaignId: 'k1', name: ' Iron Coast ' })).toEqual({
      ok: true
    })
    expect(log).toEqual([['renamed', 'g1', 'Iron Coast']])
    await expect(renamed(deps, { kithCampaignId: 'k1', name: ' ' })).rejects.toThrow('ill-formed')
  })

  test('waits for one being made for it, but not for one never finished', async () => {
    const { db, deps } = world({ linked: false })
    db.sqlite.exec("insert into kith_provisions values ('a-gm', 'k1', 'g1', 1000, null)")
    const told = { kithCampaignId: 'k1', name: 'Iron Coast' }
    await expect(renamed(deps, told, 2000)).rejects.toThrow('still being made')
    expect(await renamed(deps, told, 3_600_000)).toEqual({ ok: true })
  })
})
