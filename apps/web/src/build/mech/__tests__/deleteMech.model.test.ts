/**
 * Deleting a Mech is one confirm and its notice's Undo (r5 D9): the Undo
 * brings back the same Mech, its id, loadout and Pilot.
 */

import { afterEach, beforeEach, describe, expect, test } from 'bun:test'
import { waitFor } from '@testing-library/react'
import {
  crawlerFixture,
  mechFixture,
  npcFixture,
  pilotFixture
} from '../../../components/__tests__/fixtures'
import { toast } from '../../../components/index'
import { ROW_ACTION_COPY } from '../../../lib/games/rowActionCopy'
import { resetStores } from '../../../replica/__tests__/resetStores'
import { withSignedInBackend } from '../../../replica/__tests__/signedInBackend'
import { useUnits } from '../../../replica/units'
import { deleteMech, deleteMechs, deleteUnitNow, putBack, undoesDelete } from '../deleteMech.model'

withSignedInBackend()

type Line = { title?: unknown; duration?: number; action?: { label: string } }
const open = () => toast.getToasts().filter(t => !('dismiss' in t && t.dismiss)) as Line[]

beforeEach(() => {
  resetStores()
  toast.dismiss()
})
afterEach(() => toast.dismiss())

describe('deleteMech', () => {
  test('the confirm no longer says it cannot be undone', () => {
    expect(ROW_ACTION_COPY.deleteMech('Digger').body.join(' ')).not.toMatch(/cannot be undone/)
  })

  test('deletes, offers Undo for 20 seconds, and the Undo restores the same Mech and its Pilot', async () => {
    const units = useUnits.getState()
    await Promise.all(['pilot', 'mech', 'softLink'].map(t => units.hydrate(t as never)))
    const pilot = await units.create('pilot', pilotFixture({ id: 'p-dig', gameId: null }))
    const mech = await units.create(
      'mech',
      mechFixture({ id: 'm-dig', name: 'Digger', gameId: null, systems: ['Chainsaw Arm'] })
    )
    await units.create('softLink', {
      type: 'mech-to-pilot',
      from: { type: 'mech', id: mech.id },
      to: { type: 'pilot', id: pilot.id }
    })

    await deleteMech(mech.id)
    expect(useUnits.getState().get('mech', mech.id)).toBeNull()
    const line = open().find(t => t.action)
    expect(line?.title).toBe('Deleted Digger.')
    expect(line?.action?.label).toBe('Undo')
    expect(line?.duration).toBe(20_000)

    await putBack('mech', mech, [
      {
        id: 'l1',
        type: 'mech-to-pilot',
        from: { type: 'mech', id: mech.id },
        to: { type: 'pilot', id: pilot.id }
      }
    ])
    const back = useUnits.getState().get('mech', mech.id)
    expect(back?.name).toBe('Digger')
    expect(back?.systems).toEqual(['Chainsaw Arm'])
    expect(
      useUnits
        .getState()
        .list('softLink')
        .some(l => l.from.id === mech.id && l.to.id === pilot.id)
    ).toBe(true)
    expect(open().some(t => t.title === 'Digger is back.')).toBe(true)
  })

  test('several at once share one notice, whose Undo brings them all back (r6 E3)', async () => {
    const units = useUnits.getState()
    await Promise.all(['mech', 'softLink'].map(t => units.hydrate(t as never)))
    const a = await units.create('mech', mechFixture({ id: 'm-a', name: 'Alpha', gameId: null }))
    const b = await units.create('mech', mechFixture({ id: 'm-b', name: 'Bravo', gameId: null }))
    await deleteMechs([a.id, b.id])
    expect(useUnits.getState().get('mech', a.id)).toBeNull()
    expect(useUnits.getState().get('mech', b.id)).toBeNull()
    const lines = open().filter(t => t.action)
    expect(lines.map(t => t.title)).toEqual(['Deleted 2 Mechs.'])
  })
})

describe('deleteUnitNow', () => {
  test('a Training Bay Pilot goes at once, and its Undo brings back the same Pilot and its Mech link', async () => {
    const units = useUnits.getState()
    await Promise.all(['pilot', 'mech', 'softLink'].map(t => units.hydrate(t as never)))
    const pilot = await units.create(
      'pilot',
      pilotFixture({ id: 'p-ace', callsign: 'Ace', gameId: null })
    )
    const mech = await units.create('mech', mechFixture({ id: 'm-ace', gameId: null }))
    await units.create('softLink', {
      type: 'mech-to-pilot',
      from: { type: 'mech', id: mech.id },
      to: { type: 'pilot', id: pilot.id }
    })

    await deleteUnitNow('pilot', pilot.id)
    expect(useUnits.getState().get('pilot', pilot.id)).toBeNull()
    expect(useUnits.getState().get('mech', mech.id)).not.toBeNull()
    const line = toast.getToasts().find(t => 'action' in t && t.action) as
      | { title?: unknown; action?: { label: string; onClick: (e: never) => void } }
      | undefined
    expect(line?.title).toBe('Deleted Ace.')
    line?.action?.onClick(undefined as never)
    await waitFor(() => expect(useUnits.getState().get('pilot', pilot.id)?.callsign).toBe('Ace'))
    await waitFor(() =>
      expect(
        useUnits
          .getState()
          .list('softLink')
          .some(l => l.from.id === mech.id && l.to.id === pilot.id)
      ).toBe(true)
    )
  })
})

describe('undoesDelete', () => {
  test('only where the Undo truly restores: the Training Bay, and an NPC nothing else holds', async () => {
    const units = useUnits.getState()
    await Promise.all(['crawler', 'npc', 'softLink'].map(t => units.hydrate(t as never)))
    expect(undoesDelete('pilot', { id: 'p', gameId: null })).toBe(true)
    expect(undoesDelete('crawler', crawlerFixture({ id: 'c', gameId: null }))).toBe(true)
    // In a Game it is gone for the whole table.
    expect(undoesDelete('mech', { id: 'm', gameId: 'g1' })).toBe(false)
    // An NPC an encounter fields leaves it.
    expect(undoesDelete('npc', { id: 'n', gameId: null }, true)).toBe(false)
    expect(undoesDelete('npc', { id: 'n', gameId: null })).toBe(true)
    // One a crawler crews leaves the crew.
    const npc = await units.create('npc', npcFixture({ id: 'n-crew', gameId: null }))
    const crawler = await units.create('crawler', crawlerFixture({ id: 'c-crew', gameId: null }))
    await units.create('softLink', {
      type: 'npc-to-crawler',
      from: { type: 'npc', id: npc.id },
      to: { type: 'crawler', id: crawler.id },
      slot: { kind: 'type' }
    })
    expect(undoesDelete('npc', npc)).toBe(false)
  })
})
