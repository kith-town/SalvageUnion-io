import { describe, expect, test } from 'bun:test'
import { render, screen } from '@testing-library/react'
import type { SyncState } from '../../../replica/syncContext'
import { SyncContext } from '../../../replica/syncContext'
import { SyncLine } from '../SyncLine'

/**
 * The sync line says the connection only while a session cannot write, and
 * never to somebody who never signed in: they have nothing to be disconnected
 * from.
 */

function lineIn(state: Partial<SyncState> & Pick<SyncState, 'status'>) {
  render(
    <SyncContext.Provider value={{ canWrite: false, outdated: false, ...state }}>
      <SyncLine />
    </SyncContext.Provider>
  )
  return screen.queryByRole('status')
}

describe('SyncLine', () => {
  test('says nothing signed out, settling, or live', () => {
    expect(lineIn({ status: 'signedOut' })).toBeNull()
    expect(lineIn({ status: 'syncing' })).toBeNull()
    expect(lineIn({ status: 'live', canWrite: true })).toBeNull()
  })

  test('offline, it says what still works and what does not', () => {
    expect(lineIn({ status: 'offline' })?.textContent).toBe(
      'Offline. You can’t change Crawlers or Campaigns. Everything else still saves.'
    )
  })

  test('outdated, it says the tab is updating', () => {
    expect(lineIn({ status: 'live', outdated: true })?.textContent).toBe(
      'Updating. You can’t make changes until it’s done.'
    )
  })
})
