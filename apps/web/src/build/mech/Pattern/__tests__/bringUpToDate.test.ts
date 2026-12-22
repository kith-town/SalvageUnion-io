/** A Mech brought to its pattern keeps no marks of the copies it loses; Undo puts both back. */

import { afterEach, beforeEach, expect, test } from 'bun:test'
import { mechFixture } from '../../../../components/__tests__/fixtures'
import { toast } from '../../../../components/index'
import { resetStores } from '../../../../replica/__tests__/resetStores'
import { withSignedInBackend } from '../../../../replica/__tests__/signedInBackend'
import { LIVE_SHEET_MANUAL } from '../../../../replica/provenance'
import { useUnits } from '../../../../replica/units'
import { bringUpToDate } from '../buildConfirm.model'

withSignedInBackend()
beforeEach(() => resetStores())
afterEach(() => toast.dismiss())

test('a copy the pattern lacks takes its condition with it, and Undo brings it back beside the marks made since', async () => {
  const mech = mechFixture({
    id: 'm-behind',
    systems: ['red-laser', 'red-laser'],
    systemConditions: { 'red-laser': 'damaged', 'red-laser#2': 'destroyed' }
  })
  await useUnits.getState().adopt('mech', mech)
  const now = () => useUnits.getState().get('mech', 'm-behind')
  const pattern = {
    name: 'Lancer',
    chassisRef: mech.chassisRef,
    systems: ['red-laser'],
    modules: []
  }
  await bringUpToDate(pattern, [mech])
  expect(now()?.systems).toEqual(['red-laser'])
  expect(now()?.systemConditions).toEqual({ 'red-laser': 'damaged' })
  // A Use spent, and the copy it kept repaired, before the Undo.
  const since = { systemConditions: {}, itemUses: { 'red-laser': 1 } }
  await useUnits.getState().update('mech', 'm-behind', since, LIVE_SHEET_MANUAL)
  const line = toast.getToasts().at(-1) as { action?: { onClick: (e: never) => void } }
  line.action?.onClick(undefined as never)
  await Bun.sleep(5)
  expect(now()).toMatchObject({
    systems: mech.systems,
    systemConditions: { 'red-laser#2': 'destroyed' },
    itemUses: { 'red-laser': 1 }
  })
})
