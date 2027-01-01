import { describe, expect, test } from 'bun:test'
import { CREW_STEPS, PILOT_STEPS } from 'game-domain/rules/downtimeList'
import type { GameActArgs, GameActName } from '../acts'
import { runAct } from '../acts'
import { gameSnapshot } from '../feed'
import { AT, bodies, CREATOR, MEDIATOR, PLAYER, STRANGER, table } from './harness'

const [crewStep] = CREW_STEPS
const [pilotStep] = PILOT_STEPS
if (crewStep === undefined || pilotStep === undefined) throw new Error('no steps')

/** A Campaign with a Pilot of `PLAYER`'s, and its acts as its room runs them. */
function crewed() {
  const { room } = table()
  room.units.create(PLAYER, { id: 'p1', kind: 'pilot', body: bodies.pilot('p1'), at: AT })
  room.units.create(PLAYER, { id: 'm1', kind: 'mech', body: bodies.mech('m1'), at: AT })
  const does = <N extends GameActName>(actor: string, name: N, args: GameActArgs<N>) => {
    const before = room.events.before(name, args)
    const answer = runAct({ room, actor, gameId: 'g1', at: AT }, name, args)
    const lines = answer.ok
      ? room.events.after(actor, name, args, answer.value, before, AT).map(e => e.text)
      : []
    return { answer, lines }
  }
  const served = (actor: string) => {
    const snapshot = gameSnapshot(room, actor, 'g1')
    if (snapshot.type !== 'snapshot') throw new Error(snapshot.type)
    return snapshot.records.game?.[0]?.body.downtime
  }
  return { does, served }
}

describe('the Downtime checklist', () => {
  test('the Mediator starts and ends it, each once, and everyone is told', () => {
    const { does, served } = crewed()
    expect(does(PLAYER, 'downtime.start', undefined).answer.ok).toBe(false)
    expect(served(PLAYER)).toBeUndefined()
    expect(does(MEDIATOR, 'downtime.start', undefined).lines).toEqual(['Med began Downtime'])
    does(PLAYER, 'downtime.tick', { pilotId: 'p1', step: pilotStep.id, done: true })
    // Pressed again, what is ticked stays.
    expect(does(MEDIATOR, 'downtime.start', undefined).lines).toEqual([])
    expect(served(PLAYER)).toEqual({ startedAt: AT, crew: [], pilots: { p1: [pilotStep.id] } })
    expect(does(PLAYER, 'downtime.end', undefined).answer.ok).toBe(false)
    expect(does(MEDIATOR, 'downtime.end', undefined).lines).toEqual(['Med ended Downtime'])
    expect(does(MEDIATOR, 'downtime.end', undefined).lines).toEqual([])
    expect(served(PLAYER)).toBeUndefined()
  })

  test('a Pilot’s steps are their player’s or the Mediator’s; the crew’s are anyone’s', () => {
    const { does, served } = crewed()
    does(MEDIATOR, 'downtime.start', undefined)
    const mine = { pilotId: 'p1', step: pilotStep.id, done: true }
    expect(does(CREATOR, 'downtime.tick', mine).answer.ok).toBe(false)
    expect(does(STRANGER, 'downtime.tick', mine).answer.ok).toBe(false)
    expect(does(MEDIATOR, 'downtime.tick', mine)).toEqual({
      answer: { ok: true, value: undefined },
      lines: []
    })
    does(PLAYER, 'downtime.tick', { ...mine, done: false })
    does(CREATOR, 'downtime.tick', { step: crewStep.id, done: true })
    expect(served(CREATOR)).toEqual({ startedAt: AT, crew: [crewStep.id], pilots: { p1: [] } })
  })

  test('only a step of that list is ticked, on a Pilot, while one runs', () => {
    const { does } = crewed()
    const refusal = (args: GameActArgs<'downtime.tick'>) => {
      const { answer } = does(PLAYER, 'downtime.tick', args)
      return answer.ok ? null : answer.refusal
    }
    expect(refusal({ step: crewStep.id, done: true })).toBe('Downtime is over')
    does(MEDIATOR, 'downtime.start', undefined)
    const not = 'That is not one of these steps'
    expect(refusal({ step: pilotStep.id, done: true })).toBe(not)
    expect(refusal({ pilotId: 'p1', step: crewStep.id, done: true })).toBe(not)
    expect(refusal({ step: 'made-up', done: true })).toBe(not)
    expect(refusal({ pilotId: 'm1', step: pilotStep.id, done: true })).toBe('That is not a Pilot')
  })
})
