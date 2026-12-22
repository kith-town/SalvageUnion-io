/**
 * Save pressed again after its answer was lost: the build goes up under the
 * id it had, so a room that took it the first time does not make it twice. A
 * build changed since is a new one.
 */

import { afterEach, beforeEach, expect, test } from 'bun:test'
import { act, renderHook } from '@testing-library/react'
import type { ReactNode } from 'react'
import { acceptingRooms, roomActs, roomAnswer } from '../../../../test/roomsStub'
import { EMPTY_MECH_FORM_STATE, mechFormToCreateInput } from '../../../lib/wizard/mechFormState'
import { draftStorage } from '../../../lib/wizard/wizardDraft'
import { resetStores } from '../../../replica/__tests__/resetStores'
import { withSignedInBackend } from '../../../replica/__tests__/signedInBackend'
import { WritesBlockedOffline } from '../../../replica/sync'
import { SyncContext } from '../../../replica/syncContext'
import { useWizardFlow } from '../useWizardFlow'

withSignedInBackend()

const reset = () => {
  draftStorage().clear()
  resetStores()
  acceptingRooms()
}
beforeEach(reset)
afterEach(reset)

const wrapper = ({ children }: { children: ReactNode }) => (
  <SyncContext.Provider value={{ status: 'live', canWrite: true, outdated: false }}>
    {children}
  </SyncContext.Provider>
)

test('the same build saved again keeps its id, and a changed one gets its own', async () => {
  const tried: string[] = []
  roomAnswer.act = async (_name, args) => {
    tried.push((args as { id: string }).id)
    throw new WritesBlockedOffline()
  }
  const { result, rerender } = renderHook(
    ({ name }: { name: string }) =>
      useWizardFlow({
        entityType: 'mech',
        noun: 'Mech',
        steps: ['review'] as const,
        stepLabels: { review: 'Name & Review' },
        gateFor: () => ({ ok: true }),
        initialStep: 'review',
        submitStep: 'review',
        form: { ...EMPTY_MECH_FORM_STATE, name, chassisName: 'mule' },
        draftKey: 'test:wizard-draft',
        formDirty: true,
        schema: { safeParse: () => ({ success: true }) },
        toCreateInput: mechFormToCreateInput,
        failureMessage: 'The mech could not be saved. Try again.',
        onComplete: () => {},
        onCancel: () => {}
      }),
    { wrapper, initialProps: { name: 'Bullseye' } }
  )
  const save = () =>
    act(async () => {
      result.current.shell.onNext()
      await Bun.sleep(5)
    })

  await save()
  await save()
  expect(tried).toHaveLength(2)
  expect(tried[1]).toBe(tried[0] as string)

  rerender({ name: 'Bullseye II' })
  await save()
  expect(tried[2]).not.toBe(tried[0])

  acceptingRooms()
  await save()
  expect(roomActs.map(({ args }) => (args as { id: string }).id)).toEqual([tried[2] as string])
})
