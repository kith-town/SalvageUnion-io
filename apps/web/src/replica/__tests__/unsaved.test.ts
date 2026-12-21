/**
 * What this tab has not yet kept (`unsaved.ts`): a write on its way, or the
 * outbox's ops the device could not keep. Leaving asks first only then.
 */

import { beforeEach, describe, expect, test } from 'bun:test'
import { guardLeaving, hasUnsaved, holdOutboxUnkept, noteWrite, resetUnsaved } from '../unsaved'

beforeEach(resetUnsaved)

/** A window that counts its `beforeunload` listeners. */
function fakeWindow() {
  const held = new Set<EventListenerOrEventListenerObject>()
  return {
    held,
    addEventListener: (type: string, listener: EventListenerOrEventListenerObject) => {
      if (type === 'beforeunload') held.add(listener)
    },
    removeEventListener: (type: string, listener: EventListenerOrEventListenerObject) => {
      if (type === 'beforeunload') held.delete(listener)
    }
  }
}

describe('guardLeaving', () => {
  test('asks only while a write is on its way, and stands down once it lands', async () => {
    const win = fakeWindow()
    const stop = guardLeaving(win as never)
    expect(win.held.size).toBe(0)

    let land: () => void = () => undefined
    const write = noteWrite(new Promise<void>(resolve => (land = resolve)))
    expect(hasUnsaved()).toBe(true)
    expect(win.held.size).toBe(1)

    const event = new Event('beforeunload', { cancelable: true }) as BeforeUnloadEvent
    ;(win.held.values().next().value as (e: Event) => void)(event)
    expect(event.defaultPrevented).toBe(true)

    land()
    await write
    await Promise.resolve()
    expect(hasUnsaved()).toBe(false)
    expect(win.held.size).toBe(0)
    stop()
  })

  test('a refused write is not unsaved: it did not happen', async () => {
    const run = noteWrite(Promise.reject(new Error('refused')))
    await run.catch(() => undefined)
    await Promise.resolve()
    expect(hasUnsaved()).toBe(false)
  })

  test('asks while the outbox holds ops the device did not keep', () => {
    const win = fakeWindow()
    const stop = guardLeaving(win as never)
    holdOutboxUnkept(true)
    expect(win.held.size).toBe(1)
    holdOutboxUnkept(false)
    expect(win.held.size).toBe(0)
    stop()
  })
})
