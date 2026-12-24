import { afterAll, afterEach, beforeEach, expect, mock, test } from 'bun:test'
import { act, render } from '@testing-library/react'
import type { ReactNode } from 'react'

/**
 * The Reference's Stop Sign bands: each Campaign's sign, kept up when the
 * connection drops, since losing the line lifts nothing.
 */

import { installServerMocks, setQueryAnswers } from '../../components/__tests__/serverMock'
import { closeRooms, openRooms, serveReads } from '../../replica/__tests__/fakeRooms'
import type { SyncState } from '../../replica/syncContext'

const serverMocks = await installServerMocks({ call: () => undefined })
const { SyncContext } = await import('../../replica/syncContext')

/** A socket that never opens: the room's record is served by `fakeRooms`. */
class SilentSocket extends EventTarget {
  close(): void {}
  send(): void {}
}
const RealSocket = globalThis.WebSocket

let status: SyncState['status'] = 'live'
mock.module('../../replica/SyncProvider', () => ({
  SyncProvider: ({ children }: { children: ReactNode }) => (
    <SyncContext.Provider
      value={{ status, canWrite: status === 'live', canEditOwn: true, outdated: false }}
    >
      {children}
    </SyncContext.Provider>
  )
}))
const { StopBands } = await import('../StopBands')

beforeEach(() => {
  status = 'live'
  window.location.href = 'http://localhost/chassis/mule/'
  Object.assign(globalThis, { WebSocket: SilentSocket })
  openRooms('g1')
})
afterEach(() => {
  closeRooms()
  Object.assign(globalThis, { WebSocket: RealSocket })
})
afterAll(() => {
  serverMocks.restore()
  mock.restore()
})

test('a sign that is up stays up, and says it is offline, when the connection drops', async () => {
  const all = {
    'account.me': { _id: 'u1', displayName: 'Ash' },
    'games.listMine': [{ _id: 'g1', name: 'Tenacity', mediator: false, tableRunner: false }],
    'safety.stopSign': { stop: { shownAt: 1, mine: false }, mayLift: false }
  }
  setQueryAnswers(all)
  serveReads('g1', all)
  const view = render(<StopBands />)
  await act(async () => {})
  const band = () => document.querySelector('.su-stop-band st-stop-notice')
  expect(band()?.shadowRoot?.textContent).toContain('Stop Sign: Tenacity is paused.')
  status = 'offline'
  await act(async () => view.rerender(<StopBands />))
  expect(band()?.textContent).toContain('You are offline')
})
