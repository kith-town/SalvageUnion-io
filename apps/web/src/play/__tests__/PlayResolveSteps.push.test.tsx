import { beforeAll, describe, expect, mock, test } from 'bun:test'
import { fireEvent, render, screen } from '@testing-library/react'

/**
 * A Push after the roll (r7 B1): after a Success it is a quiet text button,
 * never the stamp the next press lands on; after a Failure it is the stamp.
 * Either way it says the Heat it adds.
 */

import { hydrateStores } from '../../components/__tests__/hydrateStores'
import type { ResolveModel } from '../actionsDeck.model'
import { PlayResolveSteps } from '../PlayResolveSteps'

beforeAll(hydrateStores)

type Resolving = Extract<ResolveModel, { kind: 'resolve' }>

function view(over: Partial<Resolving> = {}, controls: Partial<Resolving['controls']> = {}) {
  const resolve: Resolving = {
    kind: 'resolve',
    onBack: () => undefined,
    cost: { amount: 0, heat: 0, uses: 0 },
    free: true,
    rollLeads: false,
    noRoll: false,
    rollSpends: null,
    currency: 'AP',
    controls: {
      activateDisabled: false,
      onActivate: () => undefined,
      // The dice land at once: the deck asks whether the press may still go ahead.
      onRoll: still => void still?.(),
      activated: true,
      applyLabel: 'Apply',
      applyDisabled: true,
      onApply: () => undefined,
      onClear: () => undefined,
      ...controls
    },
    table: 'Core Mechanic',
    roll: null,
    applied: false,
    applyRouted: false,
    nothingToApply: false,
    closesItself: null,
    progressed: false,
    held: false,
    ...over
  }
  return resolve
}

function rolled(band: string, onPush: (still?: () => boolean) => void) {
  return view(
    {
      roll: {
        roll: band === 'success' ? 15 : 3,
        band,
        bandRange: '',
        bandLabel: band,
        bandSummary: '',
        destructive: false
      },
      nothingToApply: true
    },
    { push: { disabled: false, pushed: false, heat: 2, onPush } }
  )
}

describe('Push after the roll (r7 B1)', () => {
  test('after a Success it is a quiet button, not the stamp', () => {
    const onPush = mock(() => undefined)
    render(<PlayResolveSteps view={rolled('success', onPush)} canWrite />)
    expect(screen.queryByRole('button', { name: /on Core Mechanic/ })).toBeNull()
    const push = screen.getByRole('button', { name: 'Push · +2 Heat' })
    expect(push.className).toContain('ghost')
    fireEvent.click(push)
    expect(onPush).toHaveBeenCalledTimes(1)
  })

  test('after a Failure the stamp is Push, and says its Heat', () => {
    const onPush = mock(() => undefined)
    render(<PlayResolveSteps view={rolled('failure', onPush)} canWrite />)
    expect(screen.queryByRole('button', { name: 'Push · +2 Heat' })).toBeNull()
    const stamp = screen.getByRole('button', { name: 'Push · +2 heat on Core Mechanic' })
    expect(stamp.className).toContain('primary')
  })
})

describe('one primary per action (r8 A6)', () => {
  test('an item that rolls nothing offers Use alone: no Activate, no Core Mechanic table', () => {
    const onActivate = mock(() => undefined)
    render(
      <PlayResolveSteps
        view={view(
          { noRoll: true, free: false, nothingToApply: true },
          { activated: false, onActivate }
        )}
        canWrite
      />
    )
    expect(screen.queryByRole('button', { name: /on Core Mechanic/ })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Activate' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Start over' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Use' }))
    expect(onActivate).toHaveBeenCalledTimes(1)
  })

  test('an action that rolls has Roll the die as its one main button: no Activate', () => {
    render(
      <PlayResolveSteps
        view={view({ rollLeads: true, free: false }, { activated: false })}
        canWrite
      />
    )
    expect(screen.queryByRole('button', { name: 'Activate' })).toBeNull()
    expect(screen.getByRole('button', { name: /on Core Mechanic/ })).toBeTruthy()
  })

  test('paid before its die lands, the keyboard stays off Done until it does', () => {
    const row = (resolve: Resolving) => (
      <div className="su-play-act">
        <PlayResolveSteps view={resolve} canWrite />
        <button type="button" className="su-play-act__use">
          Cancel
        </button>
      </div>
    )
    const paid = { rollLeads: true, nothingToApply: true }
    const { rerender } = render(row(view(paid)))
    const cancel = screen.getByRole('button', { name: 'Cancel' })
    fireEvent.click(screen.getByRole('button', { name: /on Core Mechanic/ }))
    rerender(row(view({ ...paid, progressed: true })))
    expect(document.activeElement).not.toBe(cancel)
    rerender(row({ ...rolled('failure', () => undefined), rollLeads: true }))
    expect(document.activeElement).toBe(cancel)
  })

  test('a Push in the air leaves the keyboard where it is until its dice land', () => {
    let land: (() => boolean) | undefined
    const row = () => (
      <div className="su-play-act">
        <PlayResolveSteps
          view={{ ...rolled('failure', still => (land = still)), nothingToApply: true }}
          canWrite
        />
        <button type="button" className="su-play-act__use">
          Done
        </button>
      </div>
    )
    const { rerender } = render(row())
    const done = screen.getByRole('button', { name: 'Done' })
    fireEvent.click(screen.getByRole('button', { name: /^Push/ }))
    rerender(row())
    expect(document.activeElement).not.toBe(done)
    expect(land?.()).toBe(true)
    rerender(row())
    expect(document.activeElement).toBe(done)
  })
})
