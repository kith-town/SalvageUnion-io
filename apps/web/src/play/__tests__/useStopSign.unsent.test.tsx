/** A Stop Sign that got no answer says what to do about it: say it aloud. */

import { afterAll, afterEach, expect, jest, test } from 'bun:test'
import { act, renderHook } from '@testing-library/react'
import type { ReactNode } from 'react'
import { installServerMocks } from '../../components/__tests__/serverMock'

const serverMocks = await installServerMocks()
afterAll(serverMocks.restore)

const { toast } = await import('../../components/index')
const { playSafetyCopy } = await import('../../messages/play-safety')
const { gameScope } = await import('../../replica/replica')
const { openRoom } = await import('../../replica/roomSocket')
const { SyncContext } = await import('../../replica/syncContext')
const { serveTableState } = await import('../../replica/tableState')
const { useStopSign } = await import('../useStopSign')

/** A socket that opens and never says a word. */
class SilentSocket {
  static readonly OPEN = 1
  static last: SilentSocket
  readyState = 1
  onopen: (() => void) | null = null
  onclose: (() => void) | null = null
  onmessage: ((event: { data: string }) => void) | null = null
  constructor() {
    SilentSocket.last = this
  }
  send(): void {
    // Carried nowhere.
  }
  close(): void {
    // Nobody hears it.
  }
}

const real = globalThis.WebSocket
afterEach(() => {
  globalThis.WebSocket = real
  jest.useRealTimers()
  toast.dismiss()
})

test('a press on a line that answers nothing says to say it aloud, within seconds', async () => {
  window.location.href = 'http://localhost/build/'
  globalThis.WebSocket = SilentSocket as never
  serveTableState(gameScope('g1'), {
    safety: [{ appId: 'safety', body: { stop: null, mayLift: false } }]
  })
  const close = openRoom('/__rooms/games/g1/socket', gameScope('g1'), 'g1')
  SilentSocket.last.onopen?.()
  const wrapper = ({ children }: { children: ReactNode }) => (
    <SyncContext.Provider value={{ status: 'live', canWrite: true, outdated: false }}>
      {children}
    </SyncContext.Provider>
  )
  const { result } = renderHook(() => useStopSign('g1'), { wrapper })
  jest.useFakeTimers()
  await act(async () => result.current?.show())
  await act(async () => {
    jest.advanceTimersByTime(6_000)
  })
  expect(toast.getToasts().map(t => (t as { title?: unknown }).title)).toContain(
    playSafetyCopy('didNotReachTheTable')
  )
  close()
})
