import { afterAll, beforeEach, describe, expect, test } from 'bun:test'
import { act, render } from '@testing-library/react'
import { installServerMocks, setQueryAnswers } from '../../components/__tests__/serverMock'
import { accountSocketPath, gameSocketPath } from '../../rooms/routes'

/**
 * The replica's feed: signed in, a socket on the account room and one on each
 * Game the player is in (`games.listMine`); a Game they leave closes its
 * socket, and unmounting closes them all.
 */

let person: string | null = 'u1'
const opened: string[] = []
/** How often the session was asked who is signed in. */
let asked = 0
const refusedHeard = new Set<() => void>()
let ready: (() => Promise<unknown>) | null = null
const closed: string[] = []

// Captured before anything is mocked: the stand-in keeps every other export.
const realRoomSocket = { ...(await import('../roomSocket')) }
/** The Games hidden with their Kith.town campaign. */
let away: { gameId: string; hidden: boolean }[] = []
const serverMocks = await installServerMocks({
  call: name => (name === 'games.memberships' ? away : undefined),
  authReact: {
    useMyPerson: () => person,
    sessionLapsed: async () => {
      asked += 1
      return false
    }
  },
  also: {
    '../../replica/roomSocket': () => ({
      ...realRoomSocket,
      onRoomRefused: (listener: () => void) => {
        refusedHeard.add(listener)
        return () => refusedHeard.delete(listener)
      },
      beforeReopening: (work: () => Promise<unknown>) => {
        ready = work
        return () => {
          ready = null
        }
      },
      openRoom: (path: string) => {
        opened.push(path)
        return () => closed.push(path)
      }
    })
  }
})
const { RoomFeed } = await import('../RoomFeed')
const { gameGone, gamesShown } = await import('../myGames')

afterAll(() => {
  serverMocks.restore()
})

beforeEach(() => {
  person = 'u1'
  opened.length = 0
  closed.length = 0
  asked = 0
})

const games = (...ids: string[]) =>
  setQueryAnswers({ 'games.listMine': ids.map(id => ({ _id: id, name: id })) })

describe('RoomFeed', () => {
  test('signed in, it opens the account room and each Campaign’s', () => {
    games('g1', 'g2')
    const { unmount } = render(<RoomFeed />)
    expect(opened).toEqual([gameSocketPath('g1'), gameSocketPath('g2'), accountSocketPath()])
    unmount()
    expect([...closed].sort()).toEqual([...opened].sort())
  })

  test('a Campaign the player leaves closes its room', () => {
    games('g1', 'g2')
    const { rerender, unmount } = render(<RoomFeed />)
    games('g2')
    act(() => rerender(<RoomFeed />))
    expect(closed).toEqual([gameSocketPath('g1')])
    unmount()
  })

  test('writes waiting for a hidden Campaign are not let go; one left is (kith.md §9)', async () => {
    away = [
      { gameId: 'g1', hidden: true },
      { gameId: 'g2', hidden: false },
      // Shown again since the list was read.
      { gameId: 'g4', hidden: false }
    ]
    games('g2')
    let unmount = () => {}
    await act(async () => {
      unmount = render(<RoomFeed />).unmount
    })
    expect(gameGone('g1')).toBe(false)
    expect(gameGone('g2')).toBe(false)
    expect(gameGone('g3')).toBe(true)
    expect(gameGone('g4')).toBe(false)
    expect(gamesShown()).toEqual(['g2', 'g4'])
    away = []
    unmount()
  })

  test('has the session asked before a room opens again, and once one refuses this tab', async () => {
    games()
    const { unmount } = render(<RoomFeed />)
    expect(asked).toBe(0)
    await ready?.()
    expect(asked).toBe(1)
    for (const listener of refusedHeard) listener()
    expect(asked).toBe(2)
    unmount()
    expect(ready).toBeNull()
    expect(refusedHeard.size).toBe(0)
  })

  test('signed out, nothing opens', () => {
    person = null
    games('g1')
    const { container, unmount } = render(<RoomFeed />)
    expect(opened).toEqual([])
    expect(container.textContent).toBe('')
    unmount()
  })
})
