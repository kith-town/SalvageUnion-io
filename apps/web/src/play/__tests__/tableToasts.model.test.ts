import { describe, expect, test } from 'bun:test'
import type { TableEvent } from '../../rooms/game/events'
import { crewRoll, doneToMine, nowHeard, rollLine } from '../tableToasts.model'

const event = (over: Partial<TableEvent> & { _id: string }): TableEvent => ({
  ts: 1,
  kind: 'vitals',
  text: 'Nell · HP 8 → 5',
  actorId: 'nell',
  ...over
})

describe('doneToMine (r6 A3): a toast for a change another made to your own unit', () => {
  const hit = (over: Partial<TableEvent> & { _id: string }) =>
    event({ vital: { who: 'Nell', label: 'HP', from: 8, to: 5, unitId: 'p-mine' }, ...over })
  const heard = nowHeard([], null)
  const mine = new Set(['p-mine'])

  test('another member’s change to my unit is told; the first answer is history', () => {
    expect(doneToMine([hit({ _id: 'a' })], null, 'me', mine)).toBeNull()
    expect(doneToMine([hit({ _id: 'a' })], heard, 'me', mine)?._id).toBe('a')
  })

  test('not my own change, nor a change to someone else’s unit', () => {
    expect(doneToMine([hit({ _id: 'a', actorId: 'me' })], heard, 'me', mine)).toBeNull()
    expect(doneToMine([hit({ _id: 'a' })], heard, 'me', new Set(['other']))).toBeNull()
  })
})

describe('crewRoll: the newest roll of somebody else', () => {
  const roll = (over: Partial<TableEvent> & { _id: string }) =>
    event({ kind: 'roll', text: 'Nell · Core Mechanic · 18, Success', ...over })
  const heard = nowHeard([roll({ _id: 'old' })], null)

  test('the first answer is history; a new roll is told once, the newest of several', () => {
    expect(crewRoll([roll({ _id: 'a' })], null, 'me')).toBeNull()
    const events = [roll({ _id: 'b', ts: 3 }), roll({ _id: 'a', ts: 2 }), roll({ _id: 'old' })]
    expect(crewRoll(events, heard, 'me')?._id).toBe('b')
    expect(crewRoll(events, nowHeard(events, heard), 'me')).toBeNull()
  })

  test('its line is who, on what and how it landed, never the table’s words for it', () => {
    const long = 'Nell · Core Mechanic · 20 · Nailed it: You have overcome the odds: all of them.'
    expect(rollLine(roll({ _id: 'a', text: long }))).toBe('Nell · Core Mechanic · 20 · Nailed it')
    expect(rollLine(roll({ _id: 'a', text: 'Mediator rolled · 9' }))).toBe('Mediator rolled · 9')
    expect(rollLine(roll({ _id: 'a', text: `Nell · ${'far '.repeat(60)}` })).length).toBeLessThan(
      81
    )
  })

  test('not my own, nor a private or veiled one, nor any other act', () => {
    expect(crewRoll([roll({ _id: 'a', actorId: 'me' })], heard, 'me')).toBeNull()
    expect(crewRoll([roll({ _id: 'a', private: true })], heard, 'me')).toBeNull()
    expect(crewRoll([roll({ _id: 'a', veiled: true })], heard, 'me')).toBeNull()
    expect(crewRoll([event({ _id: 'a' })], heard, 'me')).toBeNull()
  })
})
