/**
 * What a table plays under, as a Game room serves it (`tableState.ts`): each
 * room's primary crawler, roster and Stop Sign.
 */

import { beforeEach, describe, expect, test } from 'bun:test'
import { gameScope, getView, resetReplica } from '../replica'
import { foldRoomMessage } from '../roomSocket'
import { forgetTableState, readTableState } from '../tableState'

const G1 = gameScope('g1')
const G2 = gameScope('g2')

const snapshot = (records: object) => ({ type: 'snapshot', units: [], records, links: [] })
const crawler = { appId: 'game', body: { primaryCrawlerId: 'c1' }, updatedAt: 1 }
const line = (id: string, displayName: string) => ({
  appId: id,
  body: { userId: id, displayName },
  updatedAt: 1
})

beforeEach(resetReplica)

describe('a Campaign room’s table state', () => {
  test('nothing is known before the room’s snapshot; after it, a missing record is none', () => {
    expect(readTableState(G1, 'game')).toBeUndefined()
    foldRoomMessage(G1, snapshot({}))
    expect(readTableState(G1, 'game')).toBeNull()
    expect(readTableState(G1, 'members')).toEqual([])
  })

  test('a snapshot serves each record as its query answered, apart from the replica’s rows', () => {
    foldRoomMessage(G1, snapshot({ game: [crawler], members: [line('b1', 'Spiders')] }))
    expect(readTableState(G1, 'game')).toEqual({ primaryCrawlerId: 'c1' })
    expect(readTableState(G1, 'members')).toEqual([{ userId: 'b1', displayName: 'Spiders' }])
    expect(readTableState(G2, 'game')).toBeUndefined()
    expect(getView().encounters).toEqual([])
  })

  test('a record changes or adds one; recordGone takes one away', () => {
    foldRoomMessage(G1, snapshot({ members: [line('b1', 'Spiders')] }))
    const before = readTableState(G1, 'members')
    expect(readTableState(G1, 'members')).toBe(before)

    foldRoomMessage(G1, { type: 'record', table: 'members', record: line('b2', 'Drowning') })
    foldRoomMessage(G1, { type: 'record', table: 'game', record: crawler })
    expect((readTableState(G1, 'members') as { userId: string }[]).map(b => b.userId)).toEqual([
      'b1',
      'b2'
    ])
    expect(readTableState(G1, 'game')).toEqual({ primaryCrawlerId: 'c1' })

    foldRoomMessage(G1, { type: 'recordGone', table: 'members', appId: 'b1' })
    expect((readTableState(G1, 'members') as { userId: string }[]).map(b => b.userId)).toEqual([
      'b2'
    ])
  })

  test('a fresh snapshot replaces the room’s state whole', () => {
    foldRoomMessage(G1, snapshot({ game: [crawler] }))
    foldRoomMessage(G1, snapshot({}))
    expect(readTableState(G1, 'game')).toBeNull()
  })

  test('a Campaign left, or signing out, forgets its state', () => {
    foldRoomMessage(G1, snapshot({ game: [crawler] }))
    foldRoomMessage(G2, snapshot({ game: [crawler] }))
    forgetTableState(G1)
    expect(readTableState(G1, 'game')).toBeUndefined()
    expect(readTableState(G2, 'game')).not.toBeUndefined()
    resetReplica()
    expect(readTableState(G2, 'game')).toBeUndefined()
  })
})
