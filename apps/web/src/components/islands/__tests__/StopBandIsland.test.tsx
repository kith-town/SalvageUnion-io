import { afterAll, beforeEach, describe, expect, mock, test } from 'bun:test'
import { act, render, waitFor } from '@testing-library/react'
import { STORED_SESSION_KEY, writeLastGame } from '../../../lib/accountHint'

/**
 * The Stop Sign's band on the Reference's pages: the connection behind it is
 * loaded only where the browser knows a Campaign of the reader's.
 */

let loads = 0
mock.module('../../../play/StopBands', () => {
  loads += 1
  return { StopBands: () => <p>Stop bands</p> }
})
const { StopBandIsland } = await import('../StopBandIsland')

beforeEach(() => localStorage.clear())
afterAll(() => mock.restore())

describe('StopBandIsland', () => {
  test('a reader in no Campaign loads nothing and sees nothing', async () => {
    const { container } = render(<StopBandIsland />)
    await act(async () => {})
    expect(container.childElementCount).toBe(0)
    expect(loads).toBe(0)
  })

  test('a reader in a Campaign gets its bands', async () => {
    localStorage.setItem(STORED_SESSION_KEY, 'session')
    writeLastGame({ id: 'g1', name: 'Tenacity' }, localStorage)
    const { container } = render(<StopBandIsland />)
    await waitFor(() => expect(container.textContent).toBe('Stop bands'))
  })
})
