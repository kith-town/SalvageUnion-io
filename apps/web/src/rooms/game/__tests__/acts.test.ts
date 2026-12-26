import { describe, expect, test } from 'bun:test'
import { runAct } from '../acts'
import {
  AT,
  bodies,
  CREATOR,
  emptyRoom,
  MEDIATOR,
  op,
  PLAYER,
  profile,
  STRANGER,
  table
} from './harness'

/** A roll as Play appends it. */
function roll(description: string) {
  return { entityType: 'game', field: 'roll', after: { description }, source: 'play', ts: AT }
}

describe('acts by name', () => {
  test('the room names the Campaign and the time, not the caller', () => {
    const { room } = emptyRoom()
    const at = AT + 7
    const made = runAct({ room, actor: PLAYER, gameId: 'g-own', at }, 'create', {
      name: 'Tenacity',
      profile: profile('Player'),
      // A caller's own gameId or time is not part of the act.
      ...({ gameId: 'g-other', at: 0 } as object)
    })
    expect(made).toEqual({ ok: true, value: null })
    expect(room.roster.read(PLAYER)).toMatchObject({ gameId: 'g-own' })
  })

  test('a refusal is an answer; a defect throws', () => {
    const { room } = table()
    const c = { room, actor: STRANGER, gameId: 'g1', at: AT }
    expect(runAct(c, 'plan.get', undefined as never)).toEqual({
      ok: false,
      refusal: 'Not a member of this Campaign'
    })
    expect(() => runAct(c, 'toString' as never, undefined as never)).toThrow(
      'No Campaign act named'
    )
  })

  test('the bot sees the actor’s own units and the primary crawler, with whose they are', () => {
    const { room } = table()
    room.units.create(PLAYER, { id: 'p1', kind: 'pilot', body: bodies.pilot('p1'), at: AT })
    room.units.create(MEDIATOR, { id: 'p2', kind: 'pilot', body: bodies.pilot('p2'), at: AT })
    room.units.create(MEDIATOR, { id: 'c1', kind: 'crawler', body: bodies.crawler('c1'), at: AT })
    const c = { room, actor: PLAYER, gameId: 'g1', at: AT }
    const mine = runAct(c, 'unitsFor', undefined as never)
    expect(mine.ok && mine.value.map(u => u.id).sort()).toEqual(['c1', 'p1'])
    expect(runAct(c, 'unit', { unitId: 'p2' })).toMatchObject({
      ok: true,
      value: { id: 'p2', kind: 'pilot', ownerName: 'Med' }
    })
    expect(runAct({ ...c, actor: STRANGER }, 'unit', { unitId: 'p1' })).toEqual({
      ok: true,
      value: null
    })
  })
})

describe('server-only op sources', () => {
  test('a client cannot forge one', () => {
    const { room } = table()
    room.units.create(PLAYER, { id: 'p1', kind: 'pilot', body: bodies.pilot('p1'), at: AT })
    const forged = op('p1', { currentHP: 1 }, { id: 'forged', source: 'mediator-proposal' })
    expect(() => room.units.submit(PLAYER, [forged])).toThrow('only come from the Campaign')
    expect(() => room.units.submit(PLAYER, [{ ...forged, source: 'ownership' }])).toThrow(
      'only come from the Campaign'
    )
  })
})

describe('every act reaches its part of the room', () => {
  test('a Campaign, act by act', () => {
    const { room } = table()
    const as = (actor: string) => ({ room, actor, gameId: 'g1', at: AT })
    const ok = <T>(answer: { ok: true; value: T } | { ok: false; refusal: string }): T => {
      if (!answer.ok) throw new Error(answer.refusal)
      return answer.value
    }
    const org = as(CREATOR)
    const med = as(MEDIATOR)
    const me = as(PLAYER)

    expect(ok(runAct(org, 'members', undefined as never))).toHaveLength(3)
    ok(runAct(me, 'updateProfile', { profile: profile('Renamed') }))
    expect(ok(runAct(med, 'resetInvite', undefined as never)).code).toEqual(expect.any(String))

    ok(runAct(me, 'createUnit', { id: 'p1', kind: 'pilot', body: bodies.pilot('p1') }))
    ok(runAct(me, 'createUnit', { id: 'm1', kind: 'mech', body: bodies.mech('m1') }))
    ok(runAct(med, 'createUnit', { id: 'c1', kind: 'crawler', body: bodies.crawler('c1') }))
    ok(runAct(med, 'setPrimaryCrawler', { crawlerId: 'c1' }))
    const link = {
      type: 'mech-to-pilot',
      from: { type: 'mech', id: 'm1' },
      to: { type: 'pilot', id: 'p1' }
    } as const
    ok(runAct(me, 'drawLink', { link }))
    expect(ok(runAct(me, 'links', undefined as never)).length).toBeGreaterThan(0)
    ok(runAct(me, 'removeLink', { link }))
    expect(ok(runAct(me, 'units', undefined as never))).toHaveLength(3)

    ok(runAct(me, 'submit', { ops: [op('p1', { motto: 'Onward' })] }))
    expect(ok(runAct(me, 'changeLog.forEntity', { entityId: 'p1' }))).toContainEqual(
      expect.objectContaining({ field: 'motto', after: 'Onward', state: 'applied' })
    )

    ok(runAct(me, 'changeLog.appendChangeLog', { entries: [roll('Ram: 14')] }))
    expect(ok(runAct(me, 'changeLog.events', undefined as never))).toContainEqual(
      expect.objectContaining({ kind: 'roll', text: 'Ram: 14' })
    )

    ok(runAct(med, 'assign', { unitId: 'm1', userId: MEDIATOR }))
    ok(runAct(med, 'removeUnit', { unitId: 'm1' }))
    ok(runAct(med, 'unassign', { unitId: 'p1' }))
    ok(runAct(med, 'setMediator', { userId: PLAYER, mediator: true }))
    expect(room.store.member(MEDIATOR)?.mediator).toBe(false)
  })
})

// r5 A11 (MD5-14): handed the table, a player saw the proposal on their own pilot as one they sent.
describe('after a hand over', () => {})
