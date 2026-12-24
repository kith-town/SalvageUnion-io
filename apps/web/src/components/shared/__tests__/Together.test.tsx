import { afterEach, describe, expect, jest, test } from 'bun:test'
import { act, cleanup, render } from '@testing-library/react'
import { useAwaited } from '../../../replica/awaited'
import type { SyncState } from '../../../replica/syncContext'
import { SyncContext } from '../../../replica/syncContext'
import { Together } from '../Together'

const LIVE: SyncState = { status: 'live', canWrite: true, outdated: false }

/** A part whose read has answered or not. */
function Part({ name, waiting }: { name: string; waiting: boolean }) {
  useAwaited(waiting)
  return <p>{name}</p>
}

const page = (waits: Record<string, boolean>, sync: SyncState = LIVE) => (
  <SyncContext value={sync}>
    <Together>
      {Object.entries(waits).map(([name, waiting]) => (
        <Part key={name} name={name} waiting={waiting} />
      ))}
    </Together>
  </SyncContext>
)

const held = (root: HTMLElement) => root.querySelector('.su-together')?.hasAttribute('data-held')

afterEach(() => {
  cleanup()
  jest.useRealTimers()
})

describe('Together', () => {
  test('holds every part until the last one’s read has answered', () => {
    const view = render(page({ crew: true, invite: true }))
    expect(held(view.container)).toBe(true)
    expect(view.getByRole('status', { name: 'Loading…' }).querySelector('st-ghost')).not.toBeNull()
    view.rerender(page({ crew: false, invite: true }))
    expect(held(view.container)).toBe(true)
    view.rerender(page({ crew: false, invite: false }))
    expect(held(view.container)).toBe(false)
    expect(view.queryByRole('status')).toBeNull()
  })

  test('is never held with everything in hand, nor again for a later read', () => {
    const view = render(page({ crew: false }))
    expect(held(view.container)).toBe(false)
    view.rerender(page({ crew: false, notes: true }))
    expect(held(view.container)).toBe(false)
  })

  test('shows what is in after four seconds', () => {
    jest.useFakeTimers()
    const view = render(page({ crew: true }))
    act(() => void jest.advanceTimersByTime(3900))
    expect(held(view.container)).toBe(true)
    act(() => void jest.advanceTimersByTime(200))
    expect(held(view.container)).toBe(false)
  })

  test('holds nothing offline or signed out, where no answer is coming', () => {
    for (const status of ['offline', 'signedOut'] as const) {
      const view = render(page({ crew: true }, { ...LIVE, status }))
      expect(held(view.container)).toBe(false)
      view.unmount()
    }
  })

  test('one inside another holds that one too, and a read above it counts', () => {
    const nested = (waiting: boolean) => (
      <SyncContext value={LIVE}>
        <Together>
          <Together waiting={waiting}>
            <p>crew</p>
          </Together>
        </Together>
      </SyncContext>
    )
    const view = render(nested(true))
    expect(view.container.querySelectorAll('[data-held]')).toHaveLength(2)
    view.rerender(nested(false))
    expect(view.container.querySelectorAll('[data-held]')).toHaveLength(0)
  })
})
