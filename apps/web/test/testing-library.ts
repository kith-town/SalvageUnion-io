import { afterEach, expect } from 'bun:test'
import { format } from 'node:util'
import * as matchers from '@testing-library/jest-dom/matchers'
import { act, cleanup, configure } from '@testing-library/react'
import { toast } from '../src/components/containers/toast'
import { holdRollsFor } from '../src/lib/rollSuspense'

expect.extend(matchers)

// Reduce async timeout for faster tests (default is 1000ms)
configure({ asyncUtilTimeout: 1000 })

// Clean up after each test, wrapping in act() to flush any pending React updates
// This prevents "not wrapped in act()" warnings from async state updates in components like TabsRoot
afterEach(async () => {
  await act(async () => {
    cleanup()
  })
  // Web-storage state (e.g. The app wizard drafts in sessionStorage) must not
  // leak across tests — a draft written by one test would silently restore
  // into the next test's pristine mount.
  sessionStorage.clear()
  localStorage.clear()
  // The document's toaster lives in the body, outside what `cleanup` takes
  // away: one test's toasts (and its live region) must not reach the next.
  toast.dismiss()
  for (const toaster of document.querySelectorAll('st-toaster')) toaster.remove()
  // So does the kit's one spoken line (`say`), a status of its own.
  for (const line of document.querySelectorAll('[data-st-say]')) line.remove()
})

// These two React warnings fail the test that raises them rather than scroll past:
// each is a real bug — a state update that lands outside act(), or a style
// longhand mixed with its shorthand, which re-rendering can drop.
const FORBIDDEN_REACT_WARNINGS = ['not wrapped in act(', 'a style property during rerender']
const consoleError = console.error
console.error = (...args: unknown[]) => {
  const [message] = args
  if (typeof message === 'string' && FORBIDDEN_REACT_WARNINGS.some(w => message.includes(w))) {
    throw new Error(`${format(...args)}\n(test/testing-library.ts fails the test on this warning.)`)
  }
  consoleError(...args)
}

// A roll's result comes at once here; `rollSuspense.test.ts` is about the wait.
holdRollsFor(0)
