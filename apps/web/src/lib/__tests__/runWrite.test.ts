/**
 * `runWrite` — the one place a fire-and-forget sheet write's failure is caught.
 *
 * The defect it replaces was `void store.update(...)`: a rejected promise with
 * nothing attached to it, which is an unhandled rejection and, to the player, a
 * control that does nothing and says nothing. So the property under test is not
 * "it toasts" (that is the toaster's job) but "nothing escapes" — for a rejection AND
 * for a synchronous throw, which an injected store can produce.
 */

import { afterEach, describe, expect, test } from 'bun:test'
import { toast } from '../../components/index'
import { WritesBlockedOffline } from '../../replica/sync'
import { reportWriteFailure, runWrite } from '../runWrite'

const realError = console.error

afterEach(() => {
  console.error = realError
  // `reportWriteFailure` raises a REAL toast in the document's toaster, which
  // outlives Testing Library's cleanup: a later file asserting on the same
  // offline refusal copy would find two matching elements and time out.
  toast.dismiss()
})

describe('runWrite', () => {
  // `bun test` fails the running test on any unhandled rejection, so the
  // assertion is the macrotask turn itself: a leaked rejection is reported
  // after the microtask checkpoint, inside it, and fails this test.
  test('a blocked write is swallowed, not left unhandled', async () => {
    runWrite(() => Promise.reject(new WritesBlockedOffline()))
    await new Promise(r => setTimeout(r, 10))
  })

  test('a synchronous throw is caught too', () => {
    // An injected test store — or any plain function — may throw rather than
    // reject, and an uncaught throw here takes out the click handler.
    const seen: unknown[] = []
    console.error = (...args: unknown[]) => seen.push(args)
    expect(() =>
      runWrite(() => {
        throw new Error('boom')
      })
    ).not.toThrow()
    expect(seen).toHaveLength(1)
  })

  test('an unexpected failure keeps its console trace', () => {
    // A blocked write is expected and needs no stack; anything else is a bug and
    // must stay diagnosable even though the player only sees a short message.
    const seen: unknown[] = []
    console.error = (...args: unknown[]) => seen.push(args)
    reportWriteFailure(new Error('schema exploded'))
    expect(seen).toHaveLength(1)
  })

  test('a blocked write does NOT log to the console', () => {
    const seen: unknown[] = []
    console.error = (...args: unknown[]) => seen.push(args)
    reportWriteFailure(new WritesBlockedOffline('settling'))
    expect(seen).toHaveLength(0)
  })
})
