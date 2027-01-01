/**
 * A burst from a room is one change (`oneChange.ts`): a tab waking after a
 * break gets a hundred messages with no gap, and React takes a page down that
 * renders again more than 50 times in a row (its error #185).
 */

import { afterEach, beforeEach, expect, spyOn, test } from 'bun:test'
import { act, render, screen } from '@testing-library/react'
import { useEffect, useState } from 'react'
import { pilotFixture } from '../../components/__tests__/fixtures'
import { onChanges, row, subscribe } from '../replica'
import { openRoom } from '../roomSocket'
import { useUnits } from '../units'
import { resetStores } from './resetStores'

class FakeSocket {
  static readonly OPEN = 1
  static last: FakeSocket
  readyState = 1
  onopen: (() => void) | null = null
  onmessage: ((event: { data: string }) => void) | null = null
  onclose: ((event: { code: number }) => void) | null = null
  constructor() {
    FakeSocket.last = this
  }
  send() {}
  close() {}
  says(message: object) {
    this.onmessage?.({ data: JSON.stringify(message) })
  }
}

const unit = (seq: number) => ({
  kind: 'pilot',
  appId: 'p1',
  gameId: null,
  owner: 'u1',
  publicRead: false,
  body: pilotFixture({ id: 'p1', trainingPoints: seq }),
  headSeq: seq,
  fieldSeqs: {},
  updatedAt: seq
})
const applied = (seq: number) => ({
  type: 'applied',
  op: {
    id: `op-${seq}`,
    unitId: 'p1',
    seq,
    baseSeq: null,
    author: null,
    at: seq,
    kind: 'manual',
    source: 'sheet',
    state: 'applied',
    patch: {},
    before: null
  },
  unit: unit(seq)
})
const settled = () => new Promise(resolve => setTimeout(resolve, 60))

const real = globalThis.WebSocket
let close = () => {}
beforeEach(() => {
  resetStores()
  globalThis.WebSocket = FakeSocket as never
  close = openRoom('http://localhost/__rooms/account/socket', 'account')
  FakeSocket.last.onopen?.()
  FakeSocket.last.says({ type: 'snapshot', units: [unit(1)], records: {}, links: [] })
})
afterEach(() => {
  close()
  globalThis.WebSocket = real
})

/** A part that follows a value with an effect, as a rolling number or a flash does. */
function Follows() {
  const points = useUnits(s => s.get('pilot', 'p1'))?.trainingPoints ?? 0
  const [shown, setShown] = useState(points)
  useEffect(() => setShown(points), [points])
  return <output>{shown}</output>
}

test('a page whose parts follow a value stands through a burst', async () => {
  render(<Follows />)
  await act(settled)
  // React's own scheduling, as in a browser: `act` would fold the burst itself.
  const env = globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }
  env.IS_REACT_ACT_ENVIRONMENT = false
  try {
    for (let seq = 2; seq <= 150; seq++) {
      FakeSocket.last.says(applied(seq))
      await Promise.resolve()
    }
    await settled()
  } finally {
    env.IS_REACT_ACT_ENVIRONMENT = true
  }
  expect(screen.getByRole('status').textContent).toBe('150')
})

test('its readers are told once, and every row is saved', async () => {
  await settled()
  let told = 0
  const saved: string[] = []
  const stops = [
    subscribe(() => void told++),
    onChanges(changes => void saved.push(...changes.map(c => c.kind)))
  ]
  // The first is shown at once; those behind it together.
  for (let seq = 2; seq <= 41; seq++) FakeSocket.last.says(applied(seq))
  expect(told).toBe(1)
  await settled()
  expect(told).toBe(2)
  expect(saved).toHaveLength(40)
  for (const stop of stops) stop()
})

test('a reader that throws keeps neither the other readers nor the next message out', async () => {
  const quiet = spyOn(console, 'error').mockImplementation(() => undefined)
  let heard = 0
  const stops = [
    subscribe(() => {
      throw new Error('a reader broke')
    }),
    subscribe(() => void heard++)
  ]
  FakeSocket.last.says(applied(2))
  FakeSocket.last.says(applied(3))
  await settled()
  expect(heard).toBeGreaterThan(0)
  expect(row('pilot', 'p1')?.trainingPoints).toBe(3)
  for (const stop of stops) stop()
  quiet.mockRestore()
})

test('what came before a close still lands', async () => {
  FakeSocket.last.says(applied(2))
  FakeSocket.last.says(applied(3))
  FakeSocket.last.onclose?.({ code: 1006 })
  expect(row('pilot', 'p1')?.trainingPoints).toBe(3)
})
