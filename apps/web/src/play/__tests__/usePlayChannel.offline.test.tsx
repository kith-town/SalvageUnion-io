import { afterEach, beforeEach, describe, expect, test } from 'bun:test'
import { act, renderHook, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { PING } from '../../rooms/presence'

/**
 * A roll held offline reaches the table (r7 B3): back online the screen is
 * writable a moment before the Game's own socket reopens, and the held roll
 * waits for that room, staying "Not sent yet" until its log row has landed.
 */

import { acceptingRooms, roomAnswer } from '../../../test/roomsStub'
import { gameScope } from '../../replica/replica'
import { openRoom } from '../../replica/roomSocket'
import { resetSync, setSyncStatus } from '../../replica/sync'
import { SyncContext } from '../../replica/syncContext'
import { clearPlayRolls, recordPlayRoll } from '../playRolls.model'
import { usePlayRollDispatch } from '../usePlayChannel'

/** A Game room's socket that opens only when the test says. */
class OpeningSocket {
  static readonly OPEN = 1
  static last: OpeningSocket | null = null
  readyState = 0
  onopen: (() => void) | null = null
  onmessage: ((event: { data: string }) => void) | null = null
  onclose: ((event: { code: number }) => void) | null = null
  acts: { id: string; name: string }[] = []
  constructor() {
    OpeningSocket.last = this
  }
  send(text: string) {
    if (text === PING) return
    const said = JSON.parse(text) as { type: string; id: string; name: string }
    if (said.type !== 'act') return
    this.acts.push(said)
    queueMicrotask(() =>
      this.onmessage?.({ data: JSON.stringify({ type: 'answered', id: said.id, value: null }) })
    )
  }
  close() {}
}

const real = globalThis.WebSocket
let closeRoom = () => {}

beforeEach(() => {
  acceptingRooms()
  clearPlayRolls()
  // No stand-in for the Game: only its own socket can take the roll.
  roomAnswer.open = gameId => gameId !== 'g1'
  globalThis.WebSocket = OpeningSocket as never
})

afterEach(() => {
  closeRoom()
  globalThis.WebSocket = real
  resetSync()
  acceptingRooms()
  clearPlayRolls()
})

function renderDispatch() {
  let canWrite = false
  const wrapper = ({ children }: { children: ReactNode }) => (
    <SyncContext.Provider
      value={{ status: canWrite ? 'live' : 'offline', canWrite, outdated: false }}
    >
      {children}
    </SyncContext.Provider>
  )
  const hook = renderHook(
    () =>
      usePlayRollDispatch({
        target: { gameId: 'g1', pilotId: 'p1' },
        rollerName: 'Rook',
        binding: null
      }),
    { wrapper }
  )
  return {
    ...hook,
    online: (writersFirst = true) => {
      canWrite = true
      if (writersFirst) setSyncStatus('live')
      hook.rerender()
    }
  }
}

const flush = () => act(() => new Promise(resolve => setTimeout(resolve, 0)))

describe('a roll held offline (r7 B3)', () => {
  test('waits for the Campaign room still opening on reconnect, then lands', async () => {
    setSyncStatus('offline')
    const { result, online } = renderDispatch()
    let roll = { id: '' }
    act(() => {
      roll = recordPlayRoll({
        tableName: 'Core Mechanic',
        rolls: [10],
        label: 'Core Mechanic',
        outcome: 'Tough Choice'
      })
    })
    expect(result.current.posts.get(roll.id)).toEqual({ kind: 'held' })

    // Back online: the Game's socket is still opening.
    closeRoom = openRoom('http://localhost/__rooms/games/g1/socket', gameScope('g1'), 'g1')
    const socket = OpeningSocket.last as OpeningSocket
    online()
    await flush()
    expect(socket.acts).toEqual([])
    expect(result.current.posts.get(roll.id)).toEqual({ kind: 'held' })

    await act(async () => {
      socket.readyState = OpeningSocket.OPEN
      socket.onopen?.()
    })
    await flush()
    expect(socket.acts.map(a => a.name)).toEqual(['changeLog.appendChangeLog'])
    expect(result.current.posts.get(roll.id)).toEqual({ kind: 'unbound' })
  })

  test.each([
    ['many dice', 'Mech Salvage', [3, 12, 18]],
    ['a table the reference has not', 'Nanite Salvage', [14]]
  ])(
    'a roll no card can replay (%s) reaches the log and is not offered to Discord',
    async (_why, tableName, rolls) => {
      setSyncStatus('offline')
      const { result, online } = renderDispatch()
      let roll = { id: '' }
      act(() => {
        roll = recordPlayRoll({ tableName, rolls, label: 'Nanites' })
      })
      closeRoom = openRoom('http://localhost/__rooms/games/g1/socket', gameScope('g1'), 'g1')
      const socket = OpeningSocket.last as OpeningSocket
      online()
      await act(async () => {
        socket.readyState = OpeningSocket.OPEN
        socket.onopen?.()
      })
      await flush()
      expect(socket.acts.map(a => a.name)).toEqual(['changeLog.appendChangeLog'])
      expect(result.current.posts.has(roll.id)).toBe(false)
    }
  )

  test('a room that never opens keeps the roll held, and it goes when the room does', async () => {
    setSyncStatus('offline')
    const { result, online } = renderDispatch()
    let roll = { id: '' }
    act(() => {
      roll = recordPlayRoll({ tableName: 'Core Mechanic', rolls: [4], label: 'Core Mechanic' })
    })
    // Online, with no room open or coming (its reconnect is backing off).
    online()
    await flush()
    expect(result.current.posts.get(roll.id)).toEqual({ kind: 'held' })

    closeRoom = openRoom('http://localhost/__rooms/games/g1/socket', gameScope('g1'), 'g1')
    const socket = OpeningSocket.last as OpeningSocket
    await act(async () => {
      socket.readyState = OpeningSocket.OPEN
      socket.onopen?.()
    })
    await flush()
    expect(socket.acts.map(a => a.name)).toEqual(['changeLog.appendChangeLog'])
    expect(result.current.posts.get(roll.id)).toEqual({ kind: 'unbound' })
  })

  test('the screen is writable before the writers are: it goes when they are', async () => {
    setSyncStatus('offline')
    closeRoom = openRoom('http://localhost/__rooms/games/g1/socket', gameScope('g1'), 'g1')
    const socket = OpeningSocket.last as OpeningSocket
    socket.readyState = OpeningSocket.OPEN
    socket.onopen?.()
    const { result, online } = renderDispatch()
    let roll = { id: '' }
    act(() => {
      roll = recordPlayRoll({ tableName: 'Core Mechanic', rolls: [12], label: 'Core Mechanic' })
    })
    // `SyncProvider` publishes the status after the screen's own effects run.
    online(false)
    await flush()
    expect(result.current.posts.get(roll.id)).toEqual({ kind: 'held' })
    await act(async () => setSyncStatus('live'))
    await flush()
    expect(socket.acts.map(a => a.name)).toEqual(['changeLog.appendChangeLog'])
    expect(result.current.posts.get(roll.id)).toEqual({ kind: 'unbound' })
  })
})

test('a roll posts to a channel bound since this screen last read that there was none', async () => {
  setSyncStatus('live')
  closeRoom = openRoom('http://localhost/__rooms/games/g1/socket', gameScope('g1'), 'g1')
  const socket = OpeningSocket.last as OpeningSocket
  socket.readyState = OpeningSocket.OPEN
  socket.onopen?.()
  const realFetch = globalThis.fetch
  const posted = { kind: 'posted', channelId: 'c1', messageId: 'm1' }
  let bound: { channelId: string } | null = null
  const calls: string[] = []
  globalThis.fetch = (async (_url: string, init?: RequestInit) => {
    const { name } = JSON.parse(String(init?.body)) as { name: string }
    calls.push(name)
    const value = name === 'channelBindings.postRoll' ? posted : bound
    return new Response(JSON.stringify({ ok: true, value }))
  }) as unknown as typeof fetch
  const roll = () =>
    recordPlayRoll({ tableName: 'Core Mechanic', rolls: [12], label: 'Core Mechanic' })
  try {
    const { result, online } = renderDispatch()
    online()
    // Still none: nothing is posted.
    let first = { id: '' }
    act(() => {
      first = roll()
    })
    await waitFor(() => expect(calls).toContain('channelBindings.current'))
    await flush()
    expect(result.current.posts.get(first.id)).toEqual({ kind: 'unbound' })
    expect(calls).not.toContain('channelBindings.postRoll')

    bound = { channelId: 'c1' }
    let second = { id: '' }
    act(() => {
      second = roll()
    })
    await waitFor(() => expect(result.current.posts.get(second.id) as unknown).toEqual(posted))
  } finally {
    globalThis.fetch = realFetch
  }
})
