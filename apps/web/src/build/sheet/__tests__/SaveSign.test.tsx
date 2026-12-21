/**
 * A sheet's quiet answer to its own writes (K18): nothing on a quick save,
 * "Saving…" on a slow one, then "Saved" briefly.
 */

import { afterEach, beforeEach, describe, expect, jest, test } from 'bun:test'
import { act, render, screen } from '@testing-library/react'
import { noteWrite, resetUnsaved } from '../../../replica/unsaved'
import { SaveSign } from '../SaveSign'

/** Past the sign's wait for a slow save (0.7 s), and past how long Saved stays (2 s). */
const SLOW_SAVE_MS = 1000
const SAVED_SIGN_MS = 2500

beforeEach(() => {
  resetUnsaved()
  jest.useFakeTimers()
})
afterEach(() => jest.useRealTimers())

/** A write the test lands. */
function write() {
  let land: () => void = () => undefined
  const run = noteWrite(new Promise<void>(resolve => (land = resolve)))
  return async () => {
    await act(async () => {
      land()
      await run
    })
  }
}

describe('SaveSign', () => {
  test('a quick save says nothing at all', async () => {
    render(<SaveSign />)
    let land: () => Promise<void> = async () => undefined
    act(() => {
      land = write()
    })
    await land()
    act(() => jest.advanceTimersByTime(SAVED_SIGN_MS))
    expect(screen.getByRole('status').textContent).toBe('')
  })

  test('a slow save says Saving…, then Saved, then nothing', async () => {
    render(<SaveSign />)
    let land: () => Promise<void> = async () => undefined
    act(() => {
      land = write()
    })
    act(() => jest.advanceTimersByTime(SLOW_SAVE_MS))
    expect(screen.getByRole('status').textContent).toBe('Saving…')
    await land()
    expect(screen.getByRole('status').textContent).toBe('Saved')
    act(() => jest.advanceTimersByTime(SAVED_SIGN_MS))
    expect(screen.getByRole('status').textContent).toBe('')
  })
})
