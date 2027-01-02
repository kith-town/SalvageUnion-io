import { afterEach, describe, expect, setSystemTime, test } from 'bun:test'
import { bodies } from '../../../rooms/game/__tests__/harness'
import { OUT_FOR_MS } from '../../../rooms/game/absences'
import { gameCall } from '../gameCalls'
import { ORG, PLAYER, world } from './gameWorld'
import { GM, linked, person, RAE } from './kithed'

/** A Mediator rolls for a player only while the player is out, whoever says so. */

afterEach(() => {
  setSystemTime()
})

const roll = { tableName: 'Core Mechanic', rolls: [17] }
const NOT_OUT = { ok: false as const, refusal: 'You can only roll for a player who is out' }
const DAY_MS = 24 * 60 * 60_000

type Room = ReturnType<ReturnType<typeof world>['game']>

/** The player's pilot and mech, and the Mediator's own pilot, in the Game. */
async function crewed(room: Room, player: string, mediator: string) {
  const create = (actor: string, id: string, kind: 'pilot' | 'mech', body: object) =>
    room.act(actor, 'createUnit', { id, kind, body })
  await create(player, 'p1', 'pilot', { ...bodies.pilot('p1'), callsign: 'Pickle' })
  await create(player, 'm1', 'mech', { ...bodies.mech('m1'), name: 'Iron Mongrel' })
  await create(mediator, 'p2', 'pilot', { ...bodies.pilot('p2'), callsign: 'Vex' })
}

async function rollsIn(room: Room, actor: string) {
  const read = await room.act(actor, 'changeLog.rolls', {})
  if (!read.ok) throw new Error(read.refusal)
  return read.value.rolls
}

describe('in a Campaign that isn’t on Kith.town', () => {
  async function table() {
    const w = world()
    const gameId = (await w.call('games.create', { name: 'Tenacity' })) as string
    await w.call('invites.redeem', { code: await w.call('invites.link', { gameId }) }, PLAYER)
    const room = w.game(gameId)
    await crewed(room, PLAYER.person, ORG.person)
    const ask = (name: string, args: object, who = ORG) =>
      gameCall(name, { gameId, ...args }, who, w.deps)
    return { ...w, room, ask }
  }

  test('the Mediator marks a player out and rolls for them, said as theirs; then not', async () => {
    const { ask, room } = await table()
    const post = (args: object) => ask('channelBindings.postRoll', { roll, ...args })
    expect(await ask('absences.read', {})).toEqual({ ok: true, value: { out: [], byHand: true } })
    expect(await post({ pilotId: 'p1', forUnit: 'p1' })).toEqual(NOT_OUT)

    const mark = { userId: PLAYER.person, out: true }
    expect(await ask('absences.mark', mark)).toEqual({
      ok: true,
      value: { out: [PLAYER.person], byHand: true }
    })
    expect(await post({ pilotId: 'p1', forUnit: 'p1' })).toMatchObject({ ok: true })
    // A mech nobody flies goes by its own name.
    expect(await post({ forUnit: 'm1' })).toMatchObject({ ok: true })
    // Nor does it take the name of a pilot somebody else holds.
    expect(await post({ forUnit: 'm1', pilotId: 'p2' })).toMatchObject({ ok: true })
    const rolls = await rollsIn(room, PLAYER.person)
    expect(rolls.map(one => [one.character, one.who, one.byGm]).sort()).toEqual([
      ['Iron Mongrel', 'Org', true],
      ['Iron Mongrel', 'Org', true],
      ['Pickle', 'Org', true]
    ])

    await ask('absences.mark', { ...mark, out: false })
    expect(await post({ pilotId: 'p1', forUnit: 'p1' })).toEqual(NOT_OUT)
    expect(await rollsIn(room, PLAYER.person)).toHaveLength(3)
  })

  test('a roll not said to be for them never takes their pilot’s name', async () => {
    const { ask, room } = await table()
    await ask('channelBindings.postRoll', { roll, pilotId: 'p1' })
    const [kept, ...none] = await rollsIn(room, ORG.person)
    expect(none).toEqual([])
    expect(kept?.who).toBe('Org')
    expect(kept).not.toHaveProperty('character')
  })

  test('only for another’s sheet, and by nobody but the Mediator', async () => {
    const { ask } = await table()
    await ask('absences.mark', { userId: PLAYER.person, out: true })
    const post = (forUnit: string, who = ORG) =>
      ask('channelBindings.postRoll', { roll, forUnit }, who)
    expect(await post('p2')).toEqual(NOT_OUT)
    const elsewhere = { ok: false as const, refusal: 'That sheet is not in this Campaign' }
    expect(await post('nowhere')).toEqual(elsewhere)
    expect(await post('')).toEqual(elsewhere)
    for (const [name, args] of [
      ['absences.read', {}],
      ['absences.mark', { userId: PLAYER.person, out: true }],
      ['channelBindings.postRoll', { roll, forUnit: 'p1' }]
    ] as const)
      expect(await ask(name, args, PLAYER)).toMatchObject({ ok: false })
    expect(await ask('absences.mark', { userId: ORG.person, out: true })).toEqual({
      ok: false,
      refusal: 'That is not a player in this Campaign'
    })
  })

  test('a mark lapses by itself, and goes with the player', async () => {
    const { ask, room } = await table()
    const out = async () => ((await ask('absences.read', {})) as { value: { out: string[] } }).value
    await ask('absences.mark', { userId: PLAYER.person, out: true })
    setSystemTime(Date.now() + OUT_FOR_MS - 60_000)
    expect((await out()).out).toEqual([PLAYER.person])
    setSystemTime(Date.now() + 120_000)
    expect((await out()).out).toEqual([])
    await ask('absences.mark', { userId: PLAYER.person, out: true })
    await room.forget(PLAYER.person)
    expect((await out()).out).toEqual([])
  })
})

describe('in a Campaign on Kith.town', () => {
  test('whoever said Out there is out while the session is played, and no mark is taken', async () => {
    const w = await linked([person(RAE.discordId)])
    const { gameId, ask, kith } = w
    await crewed(w.game(gameId), RAE.person, GM.person)
    const post = () => ask(GM, 'channelBindings.postRoll', { gameId, roll, forUnit: 'p1' })
    kith.state.seated.add(RAE.discordId)
    kith.state.intents.set(RAE.discordId, 'out')
    // The session is a week away.
    expect(await ask(GM, 'absences.read', { gameId })).toEqual({ out: [], byHand: false })
    expect(await post()).toEqual({ refused: NOT_OUT.refusal })

    setSystemTime(Date.now() + 7 * DAY_MS + 60_000)
    expect(await ask(GM, 'absences.read', { gameId })).toEqual({
      out: [RAE.person],
      byHand: false
    })
    expect(await post()).toEqual({ kind: 'unbound' })
    expect(await ask(GM, 'absences.mark', { gameId, userId: RAE.person, out: false })).toEqual({
      refused: 'Players say they’re out on Kith.town'
    })

    // Kith.town away, nobody can say they are out.
    kith.state.up = false
    expect(await post()).toEqual({ refused: expect.any(String) })
    expect(await ask(GM, 'absences.read', { gameId })).toEqual({ refused: expect.any(String) })
  })
})
