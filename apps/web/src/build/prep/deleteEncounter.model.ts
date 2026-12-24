/**
 * Deleting an encounter (r5 D9's way, as a Builder unit's): no confirm,
 * a notice whose Undo sends back the same encounter, under its own id with
 * its opposition, groups and notes. Nothing else is written by its delete: a
 * fight already on a Game's field keeps the copy it was run with, so the
 * Undo truly restores it.
 */

import { toast } from '../../components/index'
import { failedToast } from '../../lib/connection/failedToast'
import { mechCopy } from '../../messages/build-mech'
import { useEncounters } from '../../replica/collections'
import { restoreToast } from '../mech/Pattern/buildConfirm.model'

/** Delete the encounter, and say so with the Undo. Throws as `delete` does, with nothing said. */
export async function deleteEncounterNow(id: string): Promise<void> {
  const shelf = useEncounters.getState()
  const record = shelf.get(id)
  if (record === null) return
  await shelf.delete(id)
  const { name } = record
  const putBack = (): void => {
    useEncounters
      .getState()
      .restore(record)
      .then(
        () => toast.success(mechCopy('mechPutBack', { name })),
        (err: unknown) => failedToast(err, mechCopy('mechNotPutBack', { name }), putBack)
      )
  }
  restoreToast(mechCopy('mechDeleted', { name }), putBack)
}
