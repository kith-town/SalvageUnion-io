import { Database } from 'bun:sqlite'
import { describe, expect, setSystemTime, spyOn, test } from 'bun:test'
import { exports } from 'cloudflare:workers'
import { fakeKith } from 'kithtown/client/testing'
import { crawlerFixture, mechFixture, pilotFixture } from '../../components/__tests__/fixtures'
import type { UnitParcel } from '../../rooms/handoff'
import { GameRoom } from '../rooms'
import { testDb } from '../shared/__tests__/d1'
import { characters } from '../shared/kithPlayed'
import type { TableMirror } from '../tableMirror'

/**
 * The Game room's Durable Object layer under `bun test`, over a stand-in for
 * workerd's storage; `workerd/gameRoom.workerd.ts` runs the same room for
 * real. What is checked here is the wiring: the room's name, its clock, the
 * alarm, and the calls it makes to other rooms.
 */

const CREATOR = 'd-org'
const PLAYER = 'd-player'
const profile = (displayName: string) => ({ displayName, avatarUrl: null })

/** workerd's storage, as much of it as a room touches. */
function storage() {
  const db = new Database(':memory:', { strict: true })
  const state = { alarm: null as number | null }
  const kept = new Map<string, unknown>()
  return {
    state,
    sql: { exec: (query: string, ...b: never[]) => ({ toArray: () => db.query(query).all(...b) }) },
    transactionSync: <T>(fn: () => T) => db.transaction(fn)(),
    get: async (key: string) => kept.get(key),
    put: async (key: string, value: unknown) => void kept.set(key, value),
    delete: async (key: string) => kept.delete(key),
    getAlarm: async () => state.alarm,
    setAlarm: async (at: number) => {
      state.alarm = at
    },
    deleteAlarm: async () => {
      state.alarm = null
    },
    deleteAll: async () => {
      kept.clear()
      const tables = db.query("select name from sqlite_master where type = 'table'").all()
      for (const { name } of tables as { name: string }[]) db.run(`drop table "${name}"`)
    }
  }
}

const made = new Map<string, GameRoom>()

const settled = () => new Promise(resolve => setTimeout(resolve, 5))

function room(gameId: string, env: Record<string, unknown> = {}, store = storage()) {
  const waiting: Promise<unknown>[] = []
  const ctx = {
    id: { name: gameId },
    storage: store,
    blockConcurrencyWhile: async (fn: () => Promise<void>) => fn(),
    setWebSocketAutoResponse: () => {},
    getWebSockets: () => [],
    waitUntil: (promise: Promise<unknown>) => void waiting.push(promise)
  }
  const game = new GameRoom(ctx as never, env as never)
  made.set(gameId, game)
  return { game, store, waiting }
}

/** Shelves the Game room hands units to, recording what each was given. */
const shelves = new Map<string, { parcels: UnitParcel[]; left: string[] }>()
/** What every shelf refuses with, as it comes over a call between rooms: a plain error. */
let refusing: string | null = null
/** Whether every shelf is out of reach, as one is while a deploy resets it. */
let cutOff = false
const reached = () => {
  if (cutOff) throw new Error('Durable Object reset')
}
Object.assign(exports, {
  GameRoom: { getByName: (name: string) => made.get(name) },
  AccountRoom: {
    getByName: (userId: string) => {
      const shelf = shelves.get(userId) ?? { parcels: [], left: [] }
      shelves.set(userId, shelf)
      return {
        accept: async (parcel: UnitParcel) => {
          reached()
          if (refusing !== null) throw Object.assign(new Error(refusing), { name: 'RoomRefusal' })
          shelf.parcels.push(parcel)
        },
        refuseLease: async (leaseId: string) => {
          reached()
          return shelf.parcels.some(p => p.leaseId === leaseId) ? 'accepted' : 'refused'
        },
        leftGame: async (gameId: string) => void shelf.left.push(gameId)
      }
    }
  }
})

async function seeded(gameId: string, env: Record<string, unknown> = {}) {
  const made = room(gameId, env)
  const { game } = made
  game.act(CREATOR, 'create', { name: 'Tenacity', profile: profile('Org') })
  const code = game.act(CREATOR, 'inviteCode', undefined as never)
  if (!code.ok) throw new Error(code.refusal)
  game.act(PLAYER, 'redeem', { code: code.value, profile: profile('Player') })
  const body = pilotFixture({ id: 'p1', name: 'Pilot p1', callsign: 'p1', classRef: 'salvager' })
  game.act(PLAYER, 'createUnit', { id: 'p1', kind: 'pilot', body })
  return made
}

describe('the Campaign room Durable Object', () => {
  test('acts under its own name, with the real applyOp', async () => {
    const { game } = await seeded('g-acts')
    expect(game.health().schema).toBeGreaterThan(0)
    expect(game.act(PLAYER, 'read', undefined as never)).toMatchObject({
      ok: true,
      value: { gameId: 'g-acts', name: 'Tenacity' }
    })
    const op = {
      id: 'op-1',
      unitId: 'p1',
      baseSeq: 0,
      at: 0,
      kind: 'manual' as const,
      source: 'live-sheet',
      patch: { motto: 'Keep moving' }
    }
    expect(game.act(PLAYER, 'submit', { ops: [op] })).toMatchObject({
      ok: true,
      value: { ok: true }
    })
    expect(game.unitsFor(PLAYER)).toMatchObject([{ id: 'p1', body: { motto: 'Keep moving' } }])
    expect(game.unitsFor('d-stranger')).toEqual([])
    expect(await game.unit(PLAYER, 'p1')).toMatchObject({
      ownerName: 'Player',
      vitals: { kind: 'pilot' }
    })
    expect(await game.unit('d-stranger', 'p1')).toBeNull()
  })

  test('a player’s pilot follows on Kith.town as it changes, and comes off when it dies', async () => {
    const SHARED = testDb()
    SHARED.sqlite.exec(
      "insert into kith_links (game_id, kith_campaign_id, linked_at) values ('g-kith', 'k1', 1)"
    )
    const kith = fakeKith({ campaignId: 'k1', gm: CREATOR, players: [PLAYER] })
    const { game, store } = await seeded('g-kith', { SHARED, KITH: kith.binding })
    const said = async () => {
      expect(await game.tellKith(PLAYER)).toBe(true)
      return kith.state.characters.map(c => c.body)
    }
    expect(await said()).toEqual([{ name: 'p1', sheetUrl: null }])
    const change = (id: string, patch: Record<string, unknown>) =>
      game.act(PLAYER, 'submit', {
        ops: [
          { id, unitId: 'p1', baseSeq: null, at: 0, kind: 'manual', source: 'live-sheet', patch }
        ]
      } as never)
    change('op-motto', { motto: 'Keep moving' })
    change('op-name', { callsign: 'Brick' })
    expect(await said()).toHaveLength(2)
    change('op-dead', { injuries: Array(6).fill({ severity: 'major', note: '' }) })
    const [, brick, ...off] = await said()
    expect(brick).toEqual({ name: 'Brick', sheetUrl: null })
    // Said as they died, and again when asked.
    expect(off).toEqual(Array(2).fill({ name: null, sheetUrl: null }))
    // Kith.town away as it changes: kept, and said again for as long as it is.
    kith.state.up = false
    change('op-alive', { injuries: [] })
    expect(await game.tellKith(PLAYER)).toBe(false)
    await settled()
    const later = async (of: typeof game, at: number) => {
      store.state.alarm = null
      setSystemTime(at)
      await of.alarm()
      return store.state.alarm ?? 0
    }
    // The alarm runs for others too: too soon, it only waits.
    const first = await later(game, Date.now())
    expect(first).toBeGreaterThan(Date.now())
    const second = await later(game, first + 1)
    expect(second - first).toBeGreaterThan(60_000)
    // A room woken anew still holds it, and says it once Kith.town is back.
    kith.state.up = true
    const woken = room('g-kith', { SHARED, KITH: kith.binding }, store).game
    await settled()
    await later(woken, second + 1)
    expect(kith.state.characters.at(-1)?.body).toEqual({ name: 'Brick', sheetUrl: null })
    const told = kith.state.characters.length
    await later(woken, second + 120_000)
    expect(kith.state.characters).toHaveLength(told)
    // Off the Campaign, whatever Kith.town does with the seat.
    await woken.forget(PLAYER)
    expect(kith.state.characters.slice(told).map(c => c.body)).toEqual([
      { name: null, sheetUrl: null }
    ])
    setSystemTime()
  })

  test('says who plays which pilot now, for Kith.town to read', async () => {
    const SHARED = testDb()
    SHARED.sqlite.exec(
      "insert into kith_links (game_id, kith_campaign_id, linked_at) values ('g-live', 'k1', 1)"
    )
    const { game } = await seeded('g-live', { SHARED })
    const deps = { db: SHARED, game: () => game as never }
    const asked = { kithCampaignId: 'k1', siteCampaignId: 'g-live' }
    const read = async () => (await characters(deps, asked)).characters
    expect(await read()).toEqual([{ person: PLAYER, name: 'p1', sheetUrl: null }])
    const change = (id: string, patch: Record<string, unknown>) =>
      game.act(PLAYER, 'submit', {
        ops: [
          { id, unitId: 'p1', baseSeq: null, at: 0, kind: 'manual', source: 'live-sheet', patch }
        ]
      } as never)
    change('op-renamed', { callsign: 'Brick' })
    expect(await read()).toMatchObject([{ name: 'Brick' }])
    change('op-killed', { injuries: Array(6).fill({ severity: 'major', note: '' }) })
    expect(await read()).toEqual([])
    // What it can't say is never "nobody": hidden with Kith.town's, its pilots are only away.
    SHARED.sqlite.exec("insert into kith_away (kith_campaign_id, away_at) values ('k1', 1)")
    await expect(characters(deps, asked)).rejects.toThrow()
    SHARED.sqlite.exec('delete from kith_away')
    for (const wrong of [{ siteCampaignId: 'g-other' }, { kithCampaignId: 'k2' }])
      await expect(characters(deps, { ...asked, ...wrong })).rejects.toThrow()
    const { game: gone } = room('g-gone', { SHARED })
    await expect(characters({ db: SHARED, game: () => gone as never }, asked)).rejects.toThrow()
  })

  test('a pilot said while its player had no seat on Kith.town is said again once a room wakes', async () => {
    const SHARED = testDb()
    SHARED.sqlite.exec(
      "insert into kith_links (game_id, kith_campaign_id, linked_at) values ('g-late', 'k1', 1)"
    )
    const kith = fakeKith({ campaignId: 'k1', gm: CREATOR, players: [] })
    const { game, store } = await seeded('g-late', { SHARED, KITH: kith.binding })
    // Nowhere to put it: settled, as far as the room knew.
    expect(await game.tellKith(PLAYER)).toBe(true)
    expect(kith.state.characters).toEqual([])
    const told = { [PLAYER]: JSON.stringify({ name: 'p1', sheetUrl: null }), left: 'unknown' }
    await store.delete('kith-pilots-2')
    await store.put('kith-pilots', { told, tries: 0, due: 0 })
    kith.state.seated.add(PLAYER)
    const woken = room('g-late', { SHARED, KITH: kith.binding }, store).game
    await settled()
    expect(await store.get('kith-pilots')).toBeUndefined()
    expect(await store.get('kith-pilots-2')).toMatchObject({ told: { left: 'unknown' } })
    await woken.alarm()
    expect(kith.state.characters.map(c => c.body)).toEqual([{ name: 'p1', sheetUrl: null }])
  })

  test('an offer sets the alarm, and the alarm settles it back home', async () => {
    const { game: from, store } = await seeded('g-from')
    await seeded('g-to')
    await from.offer({
      leaseId: 'L1',
      unitId: 'p1',
      actor: PLAYER,
      to: { kind: 'game', gameId: 'g-to' },
      at: Date.now() - 120_000
    })
    expect(store.state.alarm).not.toBeNull()
    await from.alarm()
    expect(await from.unit(PLAYER, 'p1')).not.toBeNull()
    const op = { id: 'op-back', unitId: 'p1', baseSeq: null, at: 0, kind: 'manual' as const }
    expect(
      from.act(PLAYER, 'submit', { ops: [{ ...op, source: 'live-sheet', patch: { motto: 'x' } }] })
    ).toMatchObject({ ok: true, value: { ok: true } })
  })

  test('the alarm leaves a fresh offer for later, and the move lands', async () => {
    const { game: from, store } = await seeded('g-fresh')
    const { game: to } = await seeded('g-fresh-to')
    const parcel = await from.offer({
      leaseId: 'L2',
      unitId: 'p1',
      actor: PLAYER,
      to: { kind: 'game', gameId: 'g-fresh-to' },
      at: Date.now()
    })
    store.state.alarm = null
    await from.alarm()
    expect(store.state.alarm).not.toBeNull()
    to.act(PLAYER, 'removeUnit', { unitId: 'p1' })
    to.accept(parcel, PLAYER, Date.now())
    expect(to.refuseLease('L2', Date.now())).toBe('accepted')
    from.release('L2')
    from.cancel('L2')
    expect(await from.unit(PLAYER, 'p1')).toBeNull()
    expect(await to.unit(PLAYER, 'p1')).not.toBeNull()
  })

  test('ending a Campaign hands everything to a Builder and wipes the room', async () => {
    const { game } = await seeded('g-end')
    game.act(CREATOR, 'mediator.addNpc', { body: { name: 'Raider' } })
    expect(await game.disband(PLAYER)).toEqual({
      ok: false,
      refusal: 'Only the Mediator can do that'
    })
    expect(await game.disband(CREATOR)).toEqual({ ok: true, value: null })
    expect(shelves.get(PLAYER)?.parcels.map(p => p.unit.id)).toEqual(['p1'])
    // What was on the field went with the Game (MD3-03): a shelf here has no
    // act that takes a tray, so handing one over would have failed the ending.
    expect(shelves.get(CREATOR)?.parcels.map(p => p.unit.kind)).not.toContain('npc')
    // Each member's room drops the Game from its list.
    expect(shelves.get(CREATOR)?.left).toEqual(['g-end'])
    expect(shelves.get(PLAYER)?.left).toEqual(['g-end'])
    expect(game.act(CREATOR, 'read', undefined as never)).toEqual({ ok: true, value: null })
  })

  test('a member leaves, or the Mediator removes them: their units go home, never deleted (MD-11)', async () => {
    shelves.clear()
    const { game } = await seeded('g-leave')
    // The Mediator stays: the Game is theirs to hand over or delete.
    expect(await game.dismiss(CREATOR, CREATOR)).toEqual({
      ok: false,
      refusal: 'The Mediator cannot leave their own Campaign: hand it over or delete it instead'
    })
    // Nobody but the Mediator removes someone else.
    expect(await game.dismiss(PLAYER, CREATOR)).toMatchObject({ ok: false })
    expect(await game.dismiss('d-stranger', PLAYER)).toEqual({
      ok: false,
      refusal: 'Not a member of this Campaign'
    })
    expect(await game.dismiss(PLAYER, PLAYER)).toEqual({ ok: true, value: null })
    expect(shelves.get(PLAYER)?.parcels.map(p => p.unit.id)).toEqual(['p1'])
    expect(shelves.get(PLAYER)?.left).toEqual(['g-leave'])
    expect(await game.unit(CREATOR, 'p1')).toBeNull()
    expect(game.act(PLAYER, 'read', undefined as never)).toEqual({ ok: true, value: null })
    expect(game.act(CREATOR, 'read', undefined as never)).toMatchObject({
      ok: true,
      value: { memberCount: 1 }
    })
  })

  test('Kith.town’s copy says who is in it, its name and its Mediator; an older one says nothing', async () => {
    shelves.clear()
    const { game } = await seeded('g-kept')
    const NEW = 'd-new'
    const gone = [{ userId: CREATOR, removed: false }]
    const copy = { number: 2, name: 'Hollow', mediator: PLAYER, goes: gone }
    const joins = [{ userId: NEW, ...profile('New') }]
    expect(await game.keep({ ...copy, joins })).toBe(true)
    expect(game.act(PLAYER, 'read', undefined as never)).toMatchObject({
      ok: true,
      value: { name: 'Hollow', memberCount: 2 }
    })
    const members = () => {
      const answer = game.act(PLAYER, 'members', undefined as never)
      if (!answer.ok) throw new Error(answer.refusal)
      // Joined within one millisecond, they are listed by id: the order says nothing.
      return answer.value.map(one => [one.userId, one.mediator]).sort()
    }
    expect(members()).toEqual([
      [NEW, false],
      [PLAYER, true]
    ])
    expect(shelves.get(CREATOR)?.left).toEqual(['g-kept'])
    // Come late, the copy before it: nobody goes, and nothing is renamed.
    const late = { number: 1, name: 'Tenacity', mediator: NEW, joins: [] }
    expect(await game.keep({ ...late, goes: [{ userId: PLAYER, removed: true }] })).toBe(false)
    expect(members()).toHaveLength(2)
    // The same again changes nothing.
    expect(await game.keep({ ...copy, joins, goes: [] })).toBe(false)
  })

  // Seen in the two-account walk: a leaver's pilot came home without its mech
  // assigned. Each unit left alone, so the pairing was dropped with the first.
  test('a leaver’s pilot and mech go home still assigned to each other', async () => {
    shelves.clear()
    const { game } = await seeded('g-pair')
    const mech = mechFixture({ id: 'm1', name: 'Mech m1', chassisRef: 'iron-mongrel' })
    game.act(PLAYER, 'createUnit', { id: 'm1', kind: 'mech', body: mech })
    const pairing = {
      type: 'mech-to-pilot' as const,
      from: { type: 'mech' as const, id: 'm1' },
      to: { type: 'pilot' as const, id: 'p1' }
    }
    expect(game.act(PLAYER, 'drawLink', { link: pairing })).toMatchObject({ ok: true })
    expect(await game.dismiss(PLAYER, PLAYER)).toEqual({ ok: true, value: null })
    // Both parcels carry the pairing, so the Builder keeps it once it
    // holds both ends (the second to arrive: `AccountTransit.accept`).
    const pairings = (p: UnitParcel) => p.links.filter(l => l.type === 'mech-to-pilot').length
    const home = shelves.get(PLAYER)?.parcels.map(p => [p.unit.id, pairings(p)])
    expect(home?.sort()).toEqual([
      ['m1', 1],
      ['p1', 1]
    ])
    expect(await game.unit(CREATOR, 'p1')).toBeNull()
    expect(await game.unit(CREATOR, 'm1')).toBeNull()
  })

  /** Run `move` with every shelf out of reach, then the alarm it left once a minute has passed. */
  async function cutOffThenSettled(
    { game, store }: ReturnType<typeof room>,
    move: () => Promise<unknown>
  ) {
    store.state.alarm = null
    cutOff = true
    try {
      await expect(move()).rejects.toThrow('Durable Object reset')
    } finally {
      cutOff = false
    }
    const due = store.state.alarm as number | null
    expect(due).not.toBeNull()
    setSystemTime(new Date(due as number))
    try {
      await game.alarm()
    } finally {
      setSystemTime()
    }
  }

  test('a removal cut off midway mends itself, and the next try goes through', async () => {
    shelves.clear()
    const seat = await seeded('g-cut-off')
    const { game } = seat
    await cutOffThenSettled(seat, () => game.dismiss(CREATOR, PLAYER))
    // The pilot takes edits again, and the removal goes through.
    const op = { id: 'op-mended', unitId: 'p1', baseSeq: null, at: 0, kind: 'manual' as const }
    expect(
      game.act(PLAYER, 'submit', { ops: [{ ...op, source: 'live-sheet', patch: { motto: 'x' } }] })
    ).toMatchObject({ ok: true, value: { ok: true } })
    expect(await game.dismiss(CREATOR, PLAYER)).toEqual({ ok: true, value: null })
    expect(shelves.get(PLAYER)?.parcels.map(p => p.unit.id)).toEqual(['p1'])
  })

  test('a removal the Builder refuses is answered in its words', async () => {
    const { game } = await seeded('g-refused')
    refusing = 'That is already in your Builder'
    try {
      expect(await game.dismiss(CREATOR, PLAYER)).toEqual({ ok: false, refusal: refusing })
    } finally {
      refusing = null
    }
  })

  test('a removal tried again before then is refused in words, and puts nothing off', async () => {
    shelves.clear()
    const { game, store } = await seeded('g-again')
    store.state.alarm = null
    cutOff = true
    await expect(game.dismiss(CREATOR, PLAYER)).rejects.toThrow('Durable Object reset')
    cutOff = false
    const due = store.state.alarm as number | null
    setSystemTime(new Date(Date.now() + 30_000))
    try {
      expect(await game.dismiss(CREATOR, PLAYER)).toMatchObject({ ok: false })
      expect(store.state.alarm as number | null).toBe(due)
    } finally {
      setSystemTime()
    }
  })

  test('hidden, it sends everybody’s own units home once, and owes them back', async () => {
    shelves.clear()
    const { game } = await seeded('g-hidden')
    await game.sendHome()
    expect(shelves.get(PLAYER)?.parcels.map(p => p.unit.id)).toEqual(['p1'])
    expect(await game.unit(CREATOR, 'p1')).toBeNull()
    // Asked again, nothing moves twice and nothing owed is forgotten.
    await game.sendHome()
    expect(shelves.get(PLAYER)?.parcels).toHaveLength(1)
    expect(game.act(PLAYER, 'returning', undefined as never)).toEqual({
      ok: true,
      value: { moved: ['p1'], kept: [] }
    })
    // Still a member.
    expect(game.act(CREATOR, 'members', undefined as never)).toMatchObject({
      ok: true,
      value: expect.arrayContaining([expect.objectContaining({ userId: PLAYER })])
    })
  })

  test('hidden and shown, links to what stayed and to another player’s units are drawn again', async () => {
    shelves.clear()
    const { game } = await seeded('g-links')
    for (const id of ['c1', 'c2'])
      expect(
        game.act(CREATOR, 'createUnit', {
          id,
          kind: 'crawler',
          body: crawlerFixture({ id, name: id })
        })
      ).toMatchObject({ ok: true })
    // Docked on the crawler that is not the primary one.
    const docked = {
      type: 'pilot-to-crawler' as const,
      from: { type: 'pilot' as const, id: 'p1' },
      to: { type: 'crawler' as const, id: 'c2' }
    }
    expect(game.act(PLAYER, 'drawLink', { link: docked })).toMatchObject({ ok: true })
    // The Mediator's own mech, flown by the player's pilot.
    const mech = mechFixture({ id: 'm9', name: 'm9', chassisRef: 'iron-mongrel' })
    game.act(CREATOR, 'createUnit', { id: 'm9', kind: 'mech', body: mech })
    const flown = {
      type: 'mech-to-pilot' as const,
      from: { type: 'mech' as const, id: 'm9' },
      to: { type: 'pilot' as const, id: 'p1' }
    }
    expect(game.act(CREATOR, 'drawLink', { link: flown })).toMatchObject({ ok: true })
    await game.sendHome()
    await game.sendHome()
    const linksOf = () =>
      (game.act(CREATOR, 'links', undefined as never) as { value: unknown[] }).value
    expect(linksOf()).toEqual([])
    for (const who of [PLAYER, CREATOR]) {
      const [parcel] = shelves.get(who)?.parcels ?? []
      const back = { ...(parcel as UnitParcel), leaseId: `back-${who}`, links: [] }
      game.accept(back, who, Date.now())
    }
    await game.shownAgain()
    expect(linksOf()).toEqual(expect.arrayContaining([docked, flown]))
  })

  test('hidden and shown, a player’s own pair and the pilot’s seat are as they were, however they came back', async () => {
    shelves.clear()
    const { game } = await seeded('g-seat')
    const mech = mechFixture({ id: 'm1', name: 'Mech m1', chassisRef: 'iron-mongrel' })
    game.act(PLAYER, 'createUnit', { id: 'm1', kind: 'mech', body: mech })
    const pairing = {
      type: 'mech-to-pilot' as const,
      from: { type: 'mech' as const, id: 'm1' },
      to: { type: 'pilot' as const, id: 'p1' }
    }
    expect(game.act(PLAYER, 'drawLink', { link: pairing })).toMatchObject({ ok: true })
    game.act(PLAYER, 'seats.setRange', { pilotId: 'p1', range: 'Long' })
    await game.sendHome()
    // Each on its own, its link lost on the way.
    for (const parcel of shelves.get(PLAYER)?.parcels ?? []) {
      const back = { ...parcel, leaseId: `back-${parcel.unit.id}`, links: [] }
      game.accept(back, PLAYER, Date.now())
    }
    await game.shownAgain()
    expect(game.act(CREATOR, 'links', undefined as never)).toMatchObject({ value: [pairing] })
    expect(game.act(CREATOR, 'seats.forGame', undefined as never)).toMatchObject({
      value: expect.arrayContaining([expect.objectContaining({ pilotId: 'p1', range: 'Long' })])
    })
  })

  test('a half-deleted Campaign hands nothing over when it is hidden: its deletion does', async () => {
    shelves.clear()
    const { game } = await seeded('g-ending')
    ;(
      game as unknown as { logic: { roster: { disband(a: string, at: number): unknown } } }
    ).logic.roster.disband(CREATOR, 1)
    await game.sendHome()
    expect(shelves.get(PLAYER)?.parcels ?? []).toEqual([])
  })

  test('the Organiser removes a member the same way', async () => {
    shelves.clear()
    const { game } = await seeded('g-remove')
    expect(await game.dismiss(CREATOR, PLAYER)).toEqual({ ok: true, value: null })
    expect(shelves.get(PLAYER)?.parcels.map(p => p.unit.id)).toEqual(['p1'])
    expect(game.act(CREATOR, 'members', undefined as never)).toMatchObject({
      ok: true,
      value: [{ userId: CREATOR }]
    })
  })

  /** A Game from the Starter Set template, a player joined; its pre-gens arrive unassigned. */
  async function fromTemplate(gameId: string) {
    const { game, store, waiting } = room(gameId)
    game.act(CREATOR, 'createFromTemplate', {
      templateId: 'starter-set',
      profile: profile('Org')
    })
    const code = game.act(CREATOR, 'inviteCode', undefined as never)
    if (!code.ok) throw new Error(code.refusal)
    game.act(PLAYER, 'redeem', { code: code.value, profile: profile('Player') })
    const read = () => {
      const answer = game.act(CREATOR, 'read', undefined as never)
      if (!answer.ok || answer.value === null) throw new Error('no Campaign')
      return answer.value
    }
    /** Every pilot and mech in the room: its id, kind and holder. */
    const units = () =>
      (
        store.sql
          .exec("select id, kind, owner_id from units where kind != 'crawler'")
          .toArray() as {
          id: string
          kind: string
          owner_id: string | null
        }[]
      ).sort((a, b) => a.id.localeCompare(b.id))
    const pilots = units()
      .filter(unit => unit.kind === 'pilot')
      .map(unit => unit.id)
    return { game, store, waiting, read, units, pilots }
  }

  // LG4-03: removing a player took the Game's own pre-generated Pilot and Mech with them.
  test('removing a player leaves the Campaign’s own Pilots here, unassigned; what they brought goes home', async () => {
    shelves.clear()
    const { game, read, units, pilots } = await fromTemplate('g-pregen')
    const pregen = pilots[0] as string
    const before = units()
    expect(read().templateUnitIds?.slice().sort()).toEqual(before.map(unit => unit.id))
    expect(game.act(CREATOR, 'assign', { unitId: pregen, userId: PLAYER }).ok).toBe(true)
    // The mech it came with was handed out with it.
    expect(
      units()
        .filter(unit => unit.owner_id === PLAYER)
        .map(unit => unit.kind)
        .sort()
    ).toEqual(['mech', 'pilot'])
    const own = pilotFixture({ id: 'p-own', name: 'Own', callsign: 'OWN', classRef: 'salvager' })
    game.act(PLAYER, 'createUnit', { id: 'p-own', kind: 'pilot', body: own })

    expect(await game.dismiss(CREATOR, PLAYER)).toEqual({ ok: true, value: null })
    // Only what they brought went to their Builder.
    expect(shelves.get(PLAYER)?.parcels.map(p => p.unit.id)).toEqual(['p-own'])
    // The Game's own are all still here, and nobody holds them.
    expect(units()).toEqual(before)
    expect(units().every(unit => unit.owner_id === null)).toBe(true)
    expect(read().templateUnitIds?.slice().sort()).toEqual(before.map(unit => unit.id))
  })

  test('a player who leaves on their own leaves the Campaign’s Pilots too', async () => {
    shelves.clear()
    const { game, units, pilots } = await fromTemplate('g-pregen-leave')
    const before = units()
    expect(game.act(PLAYER, 'assign', { unitId: pilots[0] as string }).ok).toBe(true)
    expect(await game.dismiss(PLAYER, PLAYER)).toEqual({ ok: true, value: null })
    expect(shelves.get(PLAYER)?.parcels ?? []).toEqual([])
    expect(units()).toEqual(before)
  })

  test('taking a pre-gen off the roster, cut off midway, mends itself too', async () => {
    shelves.clear()
    const seat = await fromTemplate('g-shelve-cut-off')
    const { game, pilots } = seat
    const spare = pilots[0] as string
    await cutOffThenSettled(seat, () => game.shelve(CREATOR, spare))
    const went = await game.shelve(CREATOR, spare)
    if (!went.ok) throw new Error(went.refusal)
    expect(
      shelves
        .get(CREATOR)
        ?.parcels.map(p => p.unit.id)
        .sort()
    ).toEqual([...went.value].sort())
  })

  // LG4-20: spare pre-gens stayed in the crew list and in the seats for good.
  test('the Organiser takes an unused pre-gen and its mech off the roster, to their Builder', async () => {
    shelves.clear()
    const { game, read, units, pilots } = await fromTemplate('g-shelve')
    const [spare, taken] = pilots as [string, string]
    const before = read()
    const kind = new Map(units().map(unit => [unit.id, unit.kind]))
    // Not a player's to do, and not one a player holds.
    expect(await game.shelve(PLAYER, spare)).toMatchObject({ ok: false })
    expect(game.act(CREATOR, 'assign', { unitId: taken, userId: PLAYER }).ok).toBe(true)
    expect(await game.shelve(CREATOR, taken)).toEqual({
      ok: false,
      refusal: 'That Pilot is assigned to a player: unassign it first'
    })

    const went = await game.shelve(CREATOR, spare)
    if (!went.ok) throw new Error(went.refusal)
    expect(went.value.map(id => kind.get(id)).sort()).toEqual(['mech', 'pilot'])
    const parcels = shelves.get(CREATOR)?.parcels ?? []
    expect(parcels.map(p => p.unit.id).sort()).toEqual([...went.value].sort())
    // Both arrive the Organiser's, still assigned to each other.
    for (const parcel of parcels) {
      expect(parcel.unit.ownerId).toBe(CREATOR)
      expect(parcel.links.filter(l => l.type === 'mech-to-pilot')).toHaveLength(1)
    }
    // Seats count only the Pilots still on the roster.
    expect(read().pilotCount).toBe(before.pilotCount - 1)
    expect(read().mechCount).toBe(before.mechCount - 1)
    expect(units().some(unit => went.value.includes(unit.id))).toBe(false)
  })

  test('Undo puts back only what was taken off this roster, never another unit by id', async () => {
    shelves.clear()
    const { game, units, pilots } = await fromTemplate('g-unshelve')
    const [spare] = pilots as [string]
    const before = units().map(unit => unit.id)
    const refusal = 'Only what was taken off this roster can be put back'
    // Nothing was taken yet: no id is one the Undo may bring in.
    expect(await game.unshelve(CREATOR, ['somebody-elses-pilot'])).toEqual({ ok: false, refusal })
    const went = await game.shelve(CREATOR, spare)
    if (!went.ok) throw new Error(went.refusal)
    // One id it did not take refuses the whole Undo, and nothing moves in.
    expect(await game.unshelve(CREATOR, [...went.value, 'somebody-elses-pilot'])).toEqual({
      ok: false,
      refusal
    })
    expect(await game.unshelve(PLAYER, went.value)).toMatchObject({ ok: false })
    expect(units().map(unit => unit.id)).toEqual(before.filter(id => !went.value.includes(id)))
  })

  test('a Pilot the Campaign did not come with is never taken off this way', async () => {
    const { game } = await seeded('g-shelve-own')
    expect(await game.shelve(CREATOR, 'p1')).toEqual({
      ok: false,
      refusal: 'Only a Pilot this Campaign came with can be taken off its roster'
    })
  })

  test('a Campaign whose last member leaves is wiped', async () => {
    const { game } = await seeded('g-forget')
    await game.forget(PLAYER)
    expect(await game.unit(CREATOR, 'p1')).toBeNull()
    await game.forget(CREATOR)
    expect(game.act(CREATOR, 'read', undefined as never)).toEqual({ ok: true, value: null })
  })

  test('a Downtime begun and a group session started each count once toward the weekly usage signals', async () => {
    const db = testDb()
    const { game } = await seeded('g-usage', { SHARED: db })
    game.act(CREATOR, 'setMediator', { userId: CREATOR, mediator: true })
    expect(game.act(CREATOR, 'downtime.begin', undefined as never)).toEqual({
      ok: true,
      value: true
    })
    // A second press while it runs begins nothing, so counts nothing.
    expect(game.act(CREATOR, 'downtime.begin', undefined as never)).toEqual({
      ok: true,
      value: false
    })
    // A group session started counts too, once.
    expect(game.act(CREATOR, 'session.start', undefined as never)).toEqual({
      ok: true,
      value: true
    })
    game.act(CREATOR, 'session.start', undefined as never)
    await new Promise(resolve => setTimeout(resolve, 0))
    expect(db.sqlite.query('select key, count from usage_counts order by key').all()).toEqual([
      { key: 'downtime:game', count: 1 },
      { key: 'session:game', count: 1 }
    ])
  })

  test('a session that began by the Mediator playing counts as one started by its button does', async () => {
    const db = testDb()
    const { game } = await seeded('g-usage-auto', { SHARED: db })
    game.act(CREATOR, 'setMediator', { userId: CREATOR, mediator: true })
    game.act(CREATOR, 'changeLog.broadcast', { message: 'Dust storm' })
    game.act(CREATOR, 'changeLog.broadcast', { message: 'It passes' })
    game.act(CREATOR, 'session.end', undefined as never)
    game.act(CREATOR, 'session.start', undefined as never)
    await new Promise(resolve => setTimeout(resolve, 0))
    expect(db.sqlite.query('select key, count from usage_counts').all()).toEqual([
      { key: 'session:game', count: 2 }
    ])
  })

  /** The lines that wait for a quiet table, posted now. */
  const posted = ({ game }: { game: GameRoom }) =>
    (game as unknown as { discord: { mirror: TableMirror } }).discord.mirror.flush()

  /** A Game bound to channel `c-1`, and a bot that records its posts and answers `answer`. */
  async function bound(gameId: string, answer: () => Response, env: Record<string, unknown> = {}) {
    const db = testDb()
    db.sqlite
      .query(
        `insert into channel_bindings (channel_id, game_id, bound_by, channel_name, bound_at)
         values ('c-1', ?, 'd-org', 'table', 0)`
      )
      .run(gameId)
    db.sqlite
      .query(
        `insert into kith_links (game_id, kith_campaign_id, linked_at)
         values (?, 'c1', 0)`
      )
      .run(gameId)
    const posts: unknown[] = []
    const BOT = {
      fetch: async (url: string, init?: RequestInit) => {
        const { lines } = JSON.parse(String(init?.body)) as { lines?: string[] }
        posts.push(lines ?? new URL(url).pathname)
        return answer()
      }
    }
    const made = await seeded(gameId, { SHARED: db, BOT, ...env })
    made.game.act(CREATOR, 'setMediator', { userId: CREATOR, mediator: true })
    const quiet = async () => {
      posted(made)
      await Promise.all(made.waiting)
    }
    await quiet()
    posts.length = 0
    return { ...made, posts, quiet, db }
  }

  test('Discord’s last word is never that play is on while the table is stopped', async () => {
    const { game, posts, quiet, waiting } = await bound('g-stop-again', () =>
      Response.json({ ok: true, messageId: 'm' })
    )
    game.act(PLAYER, 'safety.showStop', undefined as never)
    await Promise.all(waiting)
    game.act(PLAYER, 'safety.liftStop', undefined as never)
    game.act(PLAYER, 'safety.showStop', undefined as never)
    await quiet()
    // The lifting never posted before the next showing, so it is not said at all.
    expect(posts).toEqual(['/relay/post-stop', '/relay/post-stop'])
    game.act(PLAYER, 'safety.liftStop', undefined as never)
    await quiet()
    game.act(PLAYER, 'safety.showStop', undefined as never)
    await quiet()
    expect(posts.slice(2)).toEqual([['The Stop Sign is lifted. Play resumes.'], '/relay/post-stop'])
  })

  test('a Stop Sign Discord refused is told to its shower and the Mediator, and posts afresh next time', async () => {
    const warn = spyOn(console, 'warn').mockImplementation(() => undefined)
    let answer = () => Response.json({ ok: true, messageId: 'm' })
    const { game, posts, waiting } = await bound('g-stop-missed', () => answer())
    answer = () =>
      Response.json({ ok: false, status: 404, message: 'The channel is gone.' }, { status: 502 })
    const read = (who: string) => game.act(who, 'safety.stopSign', undefined as never)
    try {
      game.act(PLAYER, 'safety.showStop', undefined as never)
      await Promise.all(waiting)
      expect(read(PLAYER)).toMatchObject({ value: { stop: { mine: true, missed: true } } })
      expect(read(CREATOR)).toMatchObject({ value: { stop: { mine: false, missed: true } } })
      const told = (who: string) => {
        const events = game.act(who, 'changeLog.events', undefined as never)
        if (!events.ok) throw new Error(events.refusal)
        return events.value.filter(e => e.text.includes('The channel is gone.')).length
      }
      expect([told(CREATOR), told(PLAYER)]).toEqual([1, 0])
      game.act(PLAYER, 'safety.liftStop', undefined as never)
      answer = () => Response.json({ ok: true, messageId: 'm' })
      game.act(PLAYER, 'safety.showStop', undefined as never)
      await Promise.all(waiting)
      expect(posts.filter(p => p === '/relay/post-stop')).toHaveLength(2)
      expect(read(PLAYER)).toEqual({
        ok: true,
        value: { stop: { shownAt: expect.any(Number), mine: true }, mayLift: true }
      })
      expect(told(CREATOR)).toBe(1)
    } finally {
      warn.mockRestore()
    }
  })

  test('a lifting Discord was too busy for is posted again, and every miss of it told', async () => {
    const warn = spyOn(console, 'warn').mockImplementation(() => undefined)
    let answer = () => Response.json({ ok: true, messageId: 'm' })
    const { game, posts, quiet, waiting } = await bound('g-lift-missed', () => answer())
    const lifted = ['The Stop Sign is lifted. Play resumes.']
    const told = () => {
      const events = game.act(CREATOR, 'changeLog.events', undefined as never)
      if (!events.ok) throw new Error(events.refusal)
      return events.value.filter(e => e.text.startsWith('Discord did not get')).length
    }
    try {
      game.act(PLAYER, 'safety.showStop', undefined as never)
      await Promise.all(waiting)
      answer = () => Response.json({ ok: false, status: 503, message: 'Busy.' }, { status: 502 })
      game.act(PLAYER, 'safety.liftStop', undefined as never)
      await quiet()
      expect(posts).toEqual(['/relay/post-stop', lifted, lifted])
      expect(told()).toBe(1)
      // Shown again before the second try, the sign goes out at once and the lifting is not said.
      const busy = answer
      answer = () => Response.json({ ok: true, messageId: 'm' })
      game.act(PLAYER, 'safety.showStop', undefined as never)
      await Promise.all(waiting)
      posts.length = 0
      answer = busy
      game.act(PLAYER, 'safety.liftStop', undefined as never)
      const lifting = quiet()
      await new Promise(resolve => setTimeout(resolve, 20))
      answer = () => Response.json({ ok: true, messageId: 'm' })
      game.act(PLAYER, 'safety.showStop', undefined as never)
      await new Promise(resolve => setTimeout(resolve, 20))
      expect(posts).toEqual([lifted, '/relay/post-stop'])
      await lifting
      expect(told()).toBe(1)
      // Told however lately another miss was.
      answer = () => Response.json({ ok: false, status: 404, message: 'Gone.' }, { status: 502 })
      game.act(CREATOR, 'changeLog.broadcast', { message: 'Back in five' })
      await Promise.all(waiting)
      expect(told()).toBe(2)
    } finally {
      warn.mockRestore()
    }
  })

  test('Kith.town runs a linked Campaign’s Stop Sign: it posts, and is told of the lifting', async () => {
    const kith = fakeKith()
    kith.state.seated.add(PLAYER)
    const { game, posts, quiet, waiting } = await bound(
      'g-stop-kith',
      () => Response.json({ ok: true, messageId: 'm' }),
      { KITH: kith.binding }
    )
    game.act(PLAYER, 'safety.showStop', undefined as never)
    await Promise.all(waiting)
    expect([...kith.state.stopsUp.values()]).toEqual([PLAYER])
    game.act(PLAYER, 'safety.liftStop', undefined as never)
    await quiet()
    expect(kith.state.stopsUp.size).toBe(0)
    // Kith.town said both in Discord, so the bot says neither.
    expect(posts).toEqual([])
    // Away, the bot says both.
    kith.state.up = false
    game.act(PLAYER, 'safety.showStop', undefined as never)
    await Promise.all(waiting)
    game.act(PLAYER, 'safety.liftStop', undefined as never)
    await quiet()
    expect(posts).toEqual(['/relay/post-stop', ['The Stop Sign is lifted. Play resumes.']])
  })

  test('unlinked while the Stop Sign is up, the bot says it is lifted', async () => {
    const kith = fakeKith()
    kith.state.seated.add(PLAYER)
    const { game, posts, quiet, waiting, db } = await bound(
      'g-stop-unlinked',
      () => Response.json({ ok: true, messageId: 'm' }),
      { KITH: kith.binding }
    )
    game.act(PLAYER, 'safety.showStop', undefined as never)
    await Promise.all(waiting)
    db.sqlite.exec("delete from kith_links where game_id = 'g-stop-unlinked'")
    game.act(PLAYER, 'safety.liftStop', undefined as never)
    await quiet()
    expect(posts).toEqual([['The Stop Sign is lifted. Play resumes.']])
  })

  test('a Stop Sign shown on Kith.town pauses the Campaign here, and Kith.town alone posts it', async () => {
    const { game, posts, quiet } = await bound('g-stop-heard', () =>
      Response.json({ ok: true, messageId: 'm' })
    )
    const up = [{ id: 'k1', name: 'Rook', account: PLAYER, gm: CREATOR }]
    expect(game.hearStop({ rev: 1, up })).toEqual([])
    expect(game.act(CREATOR, 'safety.stopSign', undefined as never)).toMatchObject({
      value: { stop: { mine: false, by: 'Rook' }, mayLift: true }
    })
    expect(game.hearStop({ rev: 2, up: [] })).toEqual([])
    expect(game.act(PLAYER, 'safety.stopSign', undefined as never)).toMatchObject({
      value: { stop: null }
    })
    await quiet()
    expect(posts).toEqual([])
  })

  test('a Stop Sign is posted after the act, once for each showing', async () => {
    const made = await seeded('g-stop')
    const { game, waiting } = made
    expect(game.act(PLAYER, 'safety.showStop', undefined as never)).toMatchObject({
      ok: true,
      value: { wentUp: true }
    })
    expect(waiting).toHaveLength(1)
    // No relay configured: the post is skipped, and the game stays paused.
    await Promise.all(waiting)
    expect(game.act(PLAYER, 'safety.stopSign', undefined as never)).toMatchObject({
      value: { stop: { mine: true } }
    })
    game.act(PLAYER, 'safety.liftStop', undefined as never)
    expect(game.act(PLAYER, 'safety.showStop', undefined as never)).toMatchObject({
      ok: true,
      value: { wentUp: true }
    })
    // The showing, the lifting for Kith.town, and the next showing.
    expect(waiting).toHaveLength(3)
    // Shown again by them while it is up, it changes nothing.
    game.act(PLAYER, 'safety.showStop', undefined as never)
    expect(waiting).toHaveLength(3)
  })

  test('the Mediator’s alert is posted after the act; a refused one is not', async () => {
    const { game, waiting } = await seeded('g-alert')
    expect(game.act(PLAYER, 'changeLog.broadcast', { message: 'Dust storm' })).toMatchObject({
      ok: false
    })
    expect(waiting).toHaveLength(0)
    game.act(CREATOR, 'setMediator', { userId: CREATOR, mediator: true })
    expect(game.act(CREATOR, 'changeLog.broadcast', { message: 'Dust storm' })).toMatchObject({
      ok: true
    })
    expect(waiting).toHaveLength(1)
    await Promise.all(waiting)
  })

  test('a lease the alarm cannot settle is logged and tried again; a socket needs the Worker’s headers', async () => {
    const { game, store } = await seeded('g-lost')
    await game.offer({
      leaseId: 'L-lost',
      unitId: 'p1',
      actor: PLAYER,
      to: { kind: 'game', gameId: 'g-nowhere' },
      at: Date.now() - 120_000
    })
    store.state.alarm = null
    await game.alarm()
    expect(store.state.alarm).not.toBeNull()
    const plain = await game.fetch(new Request('https://room/'))
    expect(plain.status).toBe(400)
  })

  test('a room reached without a name is a defect', () => {
    const ctx = {
      id: {},
      storage: storage(),
      setWebSocketAutoResponse: () => {},
      blockConcurrencyWhile: async () => {}
    }
    const nameless = new GameRoom(ctx as never, {} as never)
    expect(() => nameless.act(PLAYER, 'read', undefined as never)).toThrow('by its Campaign id')
  })
})
