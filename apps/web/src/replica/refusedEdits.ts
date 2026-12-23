/**
 * The edits made offline that a room did not take (`outbox.ts`): each stays
 * on the device until the player applies it again, on the sheet as it is now,
 * or discards it.
 */

import { useSyncExternalStore } from 'react'
import { noteFold, onMade, stoodBack } from './madeHere'
import type { RefusedEdit } from './outbox'
import { dropRefusedEdit, onRefusedEdits, refusedEdits, stillRefused } from './outbox'
import { units } from './units'

/** The refused edits as they stand, oldest first. */
export function useRefusedEdits(): readonly RefusedEdit[] {
  return useSyncExternalStore(onRefusedEdits, refusedEdits)
}

/**
 * Make a refused edit again, as a new one on the sheet as held now (`patchOn`
 * answers what of it to write there: `refusedPatch`), and let the old one go once it lands; refused again, it rejects and stays. One
 * another tab has answered is left as that tab did.
 */
export async function applyAgain(
  edit: RefusedEdit,
  patchOn: (edit: RefusedEdit, now: Readonly<Record<string, unknown>>) => Record<string, unknown>
): Promise<void> {
  const { unit, op } = edit
  if (!(await stillRefused(op.id))) return
  const patch = patchOn(edit, (units.get(unit, op.unitId) ?? {}) as Record<string, unknown>)
  let again: string | undefined
  const stop = onMade(made => {
    if (made.unitId === op.unitId && made.source === op.source) again ??= made.id
  })
  try {
    await units.update(unit, op.unitId, patch, { kind: op.kind, source: op.source })
  } finally {
    stop()
  }
  // What it was made for stands again, under the new edit.
  if (again !== undefined) {
    noteFold(op.id, again)
    stoodBack([op.id], false)
  }
  await dropRefusedEdit(op.id)
}
