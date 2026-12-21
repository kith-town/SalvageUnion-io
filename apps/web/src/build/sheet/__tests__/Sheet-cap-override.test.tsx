/**
 * Cap-override integration (P2.2 / ADR-022): a Live-Sheet stat gauge with a
 * hand-pinned maximum shows an "overridden from N" indicator + a one-click
 * revert, and reverting clears the pin with an `override` op (ADR-063).
 * Exercises the real in-memory store, signed in, with the stand-in rooms
 * recording the ops the store sends.
 */

import { afterAll, beforeEach, describe, expect, test } from 'bun:test'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { acceptingRooms, roomOps } from '../../../../test/roomsStub'
import { installServerMocks } from '../../../components/__tests__/serverMock'

const serverMocks = await installServerMocks()

/** Every field the ops the rooms took changed, with its op's kind. */
const logged = () =>
  roomOps.flatMap(({ ops }) =>
    ops.flatMap(({ kind, patch, unset = [] }) =>
      [...Object.keys(patch), ...unset].map(field => ({ kind, field }))
    )
  )

const { resetStores } = await import('../../../replica/__tests__/resetStores')
const { withSignedInBackend } = await import('../../../replica/__tests__/signedInBackend')
const { useUnits } = await import('../../../replica/units')
const { Sheet } = await import('../Sheet')

afterAll(() => {
  serverMocks.restore()
})

// Building and editing need an account (ADR-034 as amended), so these writes run signed in.
withSignedInBackend()

const basePilotInput = {
  schemaVersion: 1 as const,
  name: 'Yara Voss',
  callsign: 'Ghost',
  classRef: 'scavenger',
  abilities: [],
  equipment: [],
  motto: 'Everything burns.',
  keepsake: 'A compass.',
  appearance: 'Tall.',
  background: '',
  conditions: []
}

beforeEach(() => {
  acceptingRooms()
  resetStores()
})

describe('Live Sheet — cap override (P2.2)', () => {
  test('a pinned HP max shows the indicator; revert clears it and logs an override', async () => {
    const store = useUnits.getState()
    // maxHpOverride is an ABSOLUTE pin (ADR-022 amendment) — base 10, pinned 14.
    const pilot = await store.create('pilot', { ...basePilotInput, maxHpOverride: 14 })

    render(<Sheet kind="pilot" id={pilot.id} />)

    // The override indicator renders on the HP gauge, naming the derived value.
    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: /revert hp max to derived 10/i }).getAttribute('title')
      ).toBe('Revert to derived (10)')
    )

    // One-click revert to the derived baseline.
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /revert hp max to derived \d+/i }))
    })

    // The pin is cleared…
    await waitFor(() => {
      const fresh = useUnits.getState().get('pilot', pilot.id)
      expect(fresh?.maxHpOverride).toBeUndefined()
    })

    // …and the revert is an `override` op.
    expect(logged().some(e => e.kind === 'override' && e.field === 'maxHpOverride')).toBe(true)
  })
})
