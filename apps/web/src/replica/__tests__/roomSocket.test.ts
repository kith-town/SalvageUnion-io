/**
 * What the room sockets say, folded into the replica (`roomSocket.ts`): each
 * room is one scope, so a Game room's answer never takes the account room's
 * rows, and a row leaves only when no room still holds it.
 */

import { afterEach, beforeEach, describe, expect, jest, spyOn, test } from 'bun:test'
import { crawlerFixture, FIXTURE_NOW, pilotFixture } from '../../components/__tests__/fixtures'
import { ROOM_GONE } from '../../rooms/protocol'
import { gameScope, getView, hold } from '../replica'
import {
  beforeReopening,
  foldRoomMessage,
  gameGone,
  holdGames,
  onRoomOpen,
  onRoomRefused,
  openRoom,
  REFUSALS_BEFORE_ASKING,
  RoomDeclined,
  roomOf,
  roomReady
} from '../roomSocket'
import { WritesBlockedOffline } from '../sync'
import { resetStores } from './resetStores'

const unit = (kind: 'pilot' | 'crawler', body: { id: string }, gameId: string | null, seq = 1) => ({
  kind,
  appId: body.id,
  gameId,
  owner: 'u1',
  publicRead: false,
  body,
  headSeq: seq,
  fieldSeqs: {},
  updatedAt: seq
})

const link = {
  id: 'l1',
  createdAt: FIXTURE_NOW,
  type: 'pilot-to-crawler',
  from: { type: 'pilot', id: 'p1' },
  to: { type: 'crawler', id: 'c1' }
}

const pattern = {
  appId: 'pat-1',
  updatedAt: 1,
  body: {
    id: 'pat-1',
    schemaVersion: 1,
    name: 'Mule Pattern',
    chassisRef: 'mule',
    systems: [],
    modules: [],
    cargoLots: [],
    createdAt: FIXTURE_NOW
  }
}

const snapshot = (units: unknown[], extra: object = {}) => ({
  type: 'snapshot',
  units,
  records: {},
  links: [],
  ...extra
})

const ids = (rows: readonly { id: string }[]) => rows.map(r => r.id)
const G1 = gameScope('g1')

beforeEach(resetStores)

describe('a snapshot', () => {
  test('holds the room’s units, links and the record tables it keeps', () => {
    foldRoomMessage(
      'account',
      snapshot([unit('pilot', pilotFixture({ id: 'p1' }), null)], {
        records: { patterns: [pattern] }
      })
    )
    foldRoomMessage(
      G1,
      snapshot([unit('crawler', crawlerFixture({ id: 'c1' }), 'g1')], { links: [link] })
    )

    const view = getView()
    expect(ids(view.pilots)).toEqual(['p1'])
    expect(view.crawlers[0]?.gameId).toBe('g1')
    expect(ids(view.softLinks)).toEqual(['l1'])
    expect(ids(view.mechPatterns)).toEqual(['pat-1'])
    expect(view.hydrated.pilots).toBe(true)
  })

  test('a Campaign room’s answer leaves the account room’s rows alone', () => {
    foldRoomMessage('account', snapshot([unit('pilot', pilotFixture({ id: 'p1' }), null)]))
    foldRoomMessage(G1, snapshot([]))
    expect(ids(getView().pilots)).toEqual(['p1'])
  })

  test('a row it leaves out goes, once no room holds it', () => {
    foldRoomMessage(G1, snapshot([unit('crawler', crawlerFixture({ id: 'c1' }), 'g1')]))
    foldRoomMessage(G1, snapshot([]))
    expect(getView().crawlers).toEqual([])
  })
})

describe('deltas', () => {
  test('applied adopts a newer unit and never an older one', () => {
    foldRoomMessage(
      'account',
      snapshot([unit('pilot', pilotFixture({ id: 'p1', name: 'Old' }), null)])
    )
    const applied = (name: string, seq: number) => ({
      type: 'applied',
      op: {
        id: `op-${seq}`,
        unitId: 'p1',
        seq,
        baseSeq: seq - 1,
        author: 'u1',
        at: seq,
        kind: 'manual',
        source: 'sheet',
        state: 'applied',
        patch: { name },
        before: null
      },
      unit: unit('pilot', pilotFixture({ id: 'p1', name }), null, seq)
    })
    foldRoomMessage('account', applied('New', 3))
    foldRoomMessage('account', applied('Stale', 2))
    expect(getView().pilots[0]?.name).toBe('New')
  })

  test('gone takes the room’s claim off; links replace the room’s link set', () => {
    foldRoomMessage(
      G1,
      snapshot([unit('crawler', crawlerFixture({ id: 'c1' }), 'g1')], { links: [link] })
    )
    foldRoomMessage(G1, { type: 'gone', kind: 'crawler', appId: 'c1' })
    foldRoomMessage(G1, { type: 'links', links: [] })
    expect(getView().crawlers).toEqual([])
    expect(getView().softLinks).toEqual([])
  })

  test('record and recordGone keep a record table', () => {
    foldRoomMessage('account', { type: 'record', table: 'patterns', record: pattern })
    expect(ids(getView().mechPatterns)).toEqual(['pat-1'])
    foldRoomMessage('account', { type: 'recordGone', table: 'patterns', appId: 'pat-1' })
    expect(getView().mechPatterns).toEqual([])
  })

  test('a message that does not parse changes nothing', () => {
    foldRoomMessage('account', snapshot([unit('pilot', pilotFixture({ id: 'p1' }), null)]))
    foldRoomMessage('account', { type: 'snapshot', units: 'nope' })
    foldRoomMessage('account', undefined)
    expect(ids(getView().pilots)).toEqual(['p1'])
  })
})

describe('a row this tab wrote, fed by the rooms', () => {
  test('joins its Campaign room’s scope, so that room’s next answer decides it', () => {
    hold('pilot', pilotFixture({ id: 'p2', gameId: 'g1' }))
    foldRoomMessage('account', snapshot([]))
    expect(ids(getView().pilots)).toEqual(['p2'])
    foldRoomMessage(G1, snapshot([]))
    expect(getView().pilots).toEqual([])
  })
})

describe('openRoom', () => {
  class FakeSocket {
    static readonly OPEN = 1
    static all: FakeSocket[] = []
    readyState = 0
    onopen: (() => void) | null = null
    onmessage: ((event: { data: string }) => void) | null = null
    onclose: ((event: { code: number }) => void) | null = null
    closedWith: number | null = null
    sent: unknown[] = []
    constructor(
      readonly url: string,
      readonly protocols: string[]
    ) {
      FakeSocket.all.push(this)
    }
    send(text: string) {
      this.sent.push(JSON.parse(text))
    }
    close(code: number) {
      this.closedWith = code
    }
    opens() {
      this.readyState = FakeSocket.OPEN
      this.onopen?.()
    }
    says(message: object) {
      this.onmessage?.({ data: JSON.stringify(message) })
    }
  }

  const real = globalThis.WebSocket
  beforeEach(() => {
    globalThis.WebSocket = FakeSocket as never
    FakeSocket.all = []
    window.location.href = 'http://localhost/build/'
  })
  afterEach(() => {
    globalThis.WebSocket = real
  })

  const op = (id: string) => ({
    id,
    unitId: 'c1',
    baseSeq: 1,
    at: 1,
    kind: 'manual' as const,
    source: 'sheet',
    patch: { name: 'X' }
  })

  test('opens on the session cookie, folds what the room says, and closes for good', () => {
    const close = openRoom('/__rooms/account/socket', 'account')
    const socket = FakeSocket.all[0] as FakeSocket
    expect(socket.url).toBe('ws://localhost/__rooms/account/socket')
    expect(socket.protocols).toEqual(['su-room'])
    socket.says(snapshot([unit('pilot', pilotFixture({ id: 'p1' }), null)]))
    expect(ids(getView().pilots)).toEqual(['p1'])
    socket.opens()
    // While open, it is the room a Shelf unit writes through.
    expect(roomOf(null)).not.toBeNull()
    close()
    expect(roomOf(null)).toBeNull()
    socket.onclose?.({ code: 1000 })
    expect(socket.closedWith).toBe(1000)
    expect(FakeSocket.all).toHaveLength(1)
  })

  test('a write made while the socket is still opening waits for it, not failing as offline', async () => {
    const close = openRoom('/__rooms/account/socket', 'account')
    const socket = FakeSocket.all[0] as FakeSocket
    // The stand-in a unit test answers with is left out, so only the socket counts.
    const ready = roomReady(null, { standIns: false })
    socket.opens()
    expect(await ready).toBe(roomOf(null))
    expect(await ready).not.toBeNull()
    close()
  })

  test('opens again after a close only once what it waits for is done', async () => {
    let done: (() => void) | undefined
    const undo = beforeReopening(
      () =>
        new Promise<void>(resolve => {
          done = resolve
        })
    )
    const timer = spyOn(globalThis, 'setTimeout').mockImplementation(((run: () => void, ms = 0) => {
      // The retry comes at once; the longest wait never does.
      if (ms < 5_000) run()
      return 0
    }) as unknown as typeof setTimeout)
    try {
      const close = openRoom('/__rooms/account/socket', 'account')
      const [first] = FakeSocket.all as [FakeSocket]
      first.opens()
      first.onclose?.({ code: 1012 })
      await Promise.resolve()
      expect(FakeSocket.all).toHaveLength(1)
      done?.()
      await new Promise(resolve => queueMicrotask(() => queueMicrotask(() => resolve(null))))
      await Promise.resolve()
      expect(FakeSocket.all).toHaveLength(2)
      close()
    } finally {
      timer.mockRestore()
      undo()
    }
  })

  test('a room opened again waits for its new socket, though the old one closes after', async () => {
    // Torn down and opened again at once (a remount; React's double-run
    // effect): the old socket's close lands while the new one is opening.
    const first = openRoom('/__rooms/account/socket', 'account')
    first()
    const close = openRoom('/__rooms/account/socket', 'account')
    const [old, socket] = FakeSocket.all as [FakeSocket, FakeSocket]
    old.onclose?.({ code: 1006 })
    const ready = roomReady(null, { standIns: false })
    socket.opens()
    expect(await ready).not.toBeNull()
    expect(await ready).toBe(roomOf(null))
    close()
  })

  test('with no socket coming, or none opening in time, there is no room', async () => {
    expect(await roomReady(null, { standIns: false })).toBeNull()
    const close = openRoom('/__rooms/account/socket', 'account')
    expect(await roomReady(null, { standIns: false, waitMs: 5 })).toBeNull()
    close()
    // Closed for good, nothing is coming: no wait at all.
    expect(await roomReady(null, { standIns: false, waitMs: 60_000 })).toBeNull()
  })

  test('tells who listens each time a socket opens, until they stop', () => {
    let heard = 0
    const stop = onRoomOpen(() => heard++)
    const close = openRoom('/__rooms/account/socket', 'account')
    const socket = FakeSocket.all[0] as FakeSocket
    expect(heard).toBe(0)
    socket.opens()
    expect(heard).toBe(1)
    stop()
    socket.opens()
    expect(heard).toBe(1)
    close()
  })

  test('a socket refused again and again is heard, so the session can be asked; one that opens starts the count again', () => {
    jest.useFakeTimers()
    let heard = 0
    const stop = onRoomRefused(() => heard++)
    const close = openRoom('/__rooms/account/socket', 'account')
    try {
      const refuse = () => {
        ;(FakeSocket.all.at(-1) as FakeSocket).onclose?.({ code: 1006 })
        jest.advanceTimersByTime(30_000)
      }
      for (let i = 1; i < REFUSALS_BEFORE_ASKING; i++) refuse()
      expect(heard).toBe(0)
      refuse()
      expect(heard).toBe(1)
      refuse()
      expect(heard).toBe(2)
      // Open, then dropped: a lost network, not a refusal.
      const socket = FakeSocket.all.at(-1) as FakeSocket
      socket.opens()
      socket.onclose?.({ code: 1006 })
      expect(heard).toBe(2)
    } finally {
      close()
      stop()
      jest.useRealTimers()
    }
  })

  test('knows a Campaign the player is no longer in only once their Campaigns are listed', () => {
    let heard = 0
    const stop = onRoomOpen(() => heard++)
    expect(gameGone('g1')).toBe(false)
    holdGames(['g2'])
    expect(heard).toBe(1)
    expect(gameGone('g1')).toBe(true)
    expect(gameGone('g2')).toBe(false)
    expect(gameGone(null)).toBe(false)
    holdGames(null)
    expect(gameGone('g1')).toBe(false)
    stop()
  })

  test('while open, it is the Campaign’s room: a batch waits for its ack or declined', async () => {
    const close = openRoom('/__rooms/games/g1/socket', G1, 'g1')
    const socket = FakeSocket.all[0] as FakeSocket
    expect(roomOf('g1')).toBeNull()
    socket.opens()
    const room = roomOf('g1')
    expect(room).not.toBeNull()

    const acked = room?.submit([op('o1')])
    expect(socket.sent).toEqual([{ type: 'ops', ops: [op('o1')] }])
    socket.says({ type: 'ack', opIds: ['o1'], fresh: ['o1'] })
    expect(await acked).toEqual(['o1'])

    // A resend of what had landed: acked, and none of it applied by this batch.
    const again = room?.submit([op('o1')])
    socket.says({ type: 'ack', opIds: ['o1'], fresh: [] })
    expect(await again).toEqual([])

    const refused = room?.submit([op('o2')])
    socket.says({ type: 'declined', opIds: ['o2'], reason: 'Not yours' })
    await expect(refused).rejects.toThrow(new RoomDeclined('Not yours'))

    close()
    expect(roomOf('g1')).toBeNull()
  })

  test('closing the room fails a batch still waiting, never leaving it hanging', async () => {
    const close = openRoom('/__rooms/games/g1/socket', G1, 'g1')
    ;(FakeSocket.all[0] as FakeSocket).opens()
    const sent = roomOf('g1')?.submit([op('o1')])
    close()
    await expect(sent).rejects.toBeInstanceOf(WritesBlockedOffline)
  })

  test('a batch in flight when the socket drops goes again when it reopens', async () => {
    const close = openRoom('/__rooms/games/g1/socket', G1, 'g1')
    const first = FakeSocket.all[0] as FakeSocket
    first.opens()
    const sent = roomOf('g1')?.submit([op('o1')])
    first.onclose?.({ code: 1006 })
    expect(roomOf('g1')).toBeNull()

    await new Promise(resolve => setTimeout(resolve, 1_050))
    const second = FakeSocket.all[1] as FakeSocket
    second.opens()
    expect(second.sent).toEqual([{ type: 'ops', ops: [op('o1')] }])
    second.says({ type: 'ack', opIds: ['o1'] })
    await sent
    close()
  })

  test('a batch goes marked when it was made offline, and again so after a drop', async () => {
    const close = openRoom('/__rooms/games/g1/socket', G1, 'g1')
    const first = FakeSocket.all[0] as FakeSocket
    first.opens()
    const sent = roomOf('g1')?.submit([op('o1')], { replayed: true })
    expect(first.sent).toEqual([{ type: 'ops', ops: [op('o1')], replayed: true }])
    first.onclose?.({ code: 1006 })
    await new Promise(resolve => setTimeout(resolve, 1_050))
    const second = FakeSocket.all[1] as FakeSocket
    second.opens()
    expect(second.sent).toEqual([{ type: 'ops', ops: [op('o1')], replayed: true }])
    second.says({ type: 'ack', opIds: ['o1'] })
    await sent
    close()
  })

  test('a socket the room closes for good is not reopened, and what waited fails', async () => {
    const close = openRoom('/__rooms/games/g1/socket', G1, 'g1')
    const socket = FakeSocket.all[0] as FakeSocket
    socket.opens()
    const sent = roomOf('g1')?.submit([op('o1')])
    socket.onclose?.({ code: ROOM_GONE })
    await expect(sent).rejects.toBeInstanceOf(WritesBlockedOffline)
    expect(roomOf('g1')).toBeNull()
    await new Promise(resolve => setTimeout(resolve, 1_050))
    expect(FakeSocket.all).toHaveLength(1)
    close()
  })

  test('an act waits for its answer: a value, or the room’s refusal', async () => {
    const close = openRoom('/__rooms/games/g1/socket', G1, 'g1')
    const socket = FakeSocket.all[0] as FakeSocket
    socket.opens()
    const room = roomOf('g1')

    const spent = room?.act('salvageArea.spend', {})
    const sent = socket.sent[0] as { type: string; id: string; name: string; args: unknown }
    expect(sent).toEqual({ type: 'act', id: sent.id, name: 'salvageArea.spend', args: {} })
    socket.says({ type: 'answered', id: sent.id, value: { techLevel: 2, supply: 3 } })
    expect(await spent).toEqual({ techLevel: 2, supply: 3 })

    const lifted = room?.act('safety.liftStop', {})
    const second = socket.sent[1] as { id: string }
    socket.says({ type: 'refused', id: second.id, reason: 'Not yours' })
    await expect(lifted).rejects.toThrow(new RoomDeclined('Not yours'))
    close()
  })

  test('an act in flight when the socket drops fails, and is not sent again', async () => {
    const close = openRoom('/__rooms/games/g1/socket', G1, 'g1')
    const socket = FakeSocket.all[0] as FakeSocket
    socket.opens()
    const room = roomOf('g1')
    const passed = room?.act('scene.passHour', {})
    socket.readyState = 3
    socket.onclose?.({ code: 1000 })
    await expect(passed).rejects.toBeInstanceOf(WritesBlockedOffline)
    await expect(room?.act('scene.passHour', {})).rejects.toBeInstanceOf(WritesBlockedOffline)
    close()
  })
})
