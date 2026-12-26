/**
 * `useTableRead` answers a read from its room's record as the read of that
 * name does, and `useTableAct` sends an act to the room
 * it names, refused offline when that room is not open.
 */

import { afterEach, describe, expect, spyOn, test } from 'bun:test'
import { act, cleanup, renderHook } from '@testing-library/react'
import { WritesBlockedOffline } from '../sync'
import { namedMembers, useTableAct, useTableRead } from '../useTable'
import { acts, answerActs, closeRooms, openRooms, serve } from './fakeRooms'

afterEach(() => {
  cleanup()
  closeRooms()
})

const line = (id: string) => ({ _id: id, ts: 1, kind: 'join', text: id, actorId: null })
const member = (userId: string, displayName: string | null) => ({
  userId,
  mediator: false,
  joinedAt: 0,
  displayName,
  avatarUrl: null
})

describe('useTableRead', () => {
  test('undefined before the room’s snapshot, and while skipped', () => {
    const { result } = renderHook(() => useTableRead('changeLog.events', { gameId: 'g1' }))
    expect(result.current).toBeUndefined()
    act(() => serve('g1', { events: [line('e1')] }))
    expect(result.current).toHaveLength(1)
    const skipped = renderHook(() => useTableRead('changeLog.events', 'skip'))
    expect(skipped.result.current).toBeUndefined()
  })

  test('a list as the room keeps it, and the same answer until it changes', () => {
    serve('g1', { events: [line('e1'), line('e2')] })
    const { result, rerender } = renderHook(() =>
      useTableRead('changeLog.events', { gameId: 'g1' })
    )
    const first = result.current
    expect(first?.map(e => e._id)).toEqual(['e1', 'e2'])
    rerender()
    expect(result.current).toBe(first as never)
  })

  test('one row, or null once served without it', () => {
    serve('g1', { crew: { pilots: [], mechs: [] } })
    serve('g2', {})
    const crew = renderHook(() => useTableRead('crew.vitals', { gameId: 'g1' }))
    expect(crew.result.current).toEqual({ pilots: [], mechs: [] } as never)
    const none = renderHook(() => useTableRead('crew.vitals', { gameId: 'g2' }))
    expect(none.result.current).toBeNull()
  })

  test('the roster names a member with no name by their place, the same answer until it changes', () => {
    // Their account names are asked of the server: here, never answered.
    const asked = spyOn(globalThis, 'fetch').mockReturnValue(new Promise(() => {}) as never)
    serve('g1', { members: [member('d1', 'Rook'), member('d2', null)] })
    const { result, rerender } = renderHook(() => useTableRead('games.members', { gameId: 'g1' }))
    expect(result.current?.map(m => m.displayName)).toEqual(['Rook', 'Player 2'])
    const first = result.current
    rerender()
    expect(result.current).toBe(first as never)
    asked.mockRestore()
  })
})

describe('useTableAct', () => {
  test('sends the act by name to the room it names, and answers its value', async () => {
    openRooms('g1')
    answerActs(() => ({ wentUp: true }))
    const { result } = renderHook(() => useTableAct('safety.liftStop', 'g1'))
    let answer: unknown
    await act(async () => {
      answer = await result.current({ shownAt: 3 })
    })
    expect(answer).toEqual({ wentUp: true })
    expect(acts).toEqual([{ gameId: 'g1', name: 'safety.liftStop', args: { shownAt: 3 } }])
  })

  test('refused offline when the room is not open', async () => {
    const { result } = renderHook(() => useTableAct('safety.showStop', 'g2'))
    await expect(result.current(undefined)).rejects.toBeInstanceOf(WritesBlockedOffline)
  })
})

describe('namedMembers', () => {
  const named = (userId: string, displayName: string) => ({
    userId,
    mediator: false,
    joinedAt: 0,
    displayName
  })

  test('a member’s account name, read fresh, outranks the one the Campaign holds', () => {
    const roster = [named('d1', 'Crewmate'), named('d2', 'stumunculus'), named('d3', 'Crewmate')]
    const names = { d1: 'Thicc Uotan', d2: 'stumunculus' }
    expect(namedMembers(roster, names).map(m => m.displayName)).toEqual([
      'Thicc Uotan',
      'stumunculus',
      'Crewmate'
    ])
    // The same member is the same object when nothing changed.
    expect(namedMembers(roster, names)[1]).toBe(roster[1])
  })

  test('until the names land, the Campaign’s own', () => {
    expect(namedMembers([named('d1', 'Crewmate')], undefined)[0]?.displayName).toBe('Crewmate')
  })
})
