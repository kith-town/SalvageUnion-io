import { describe, expect, test } from 'bun:test'
import type { TableEvent } from '../../rooms/game/events'
import { doneToMine, nowHeard } from '../tableToasts.model'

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
