/**
 * The edits set aside for the player (`waitingEdits.ts`): one the room did not
 * take, or this screen's side of a value changed in two places. Each stays on
 * the device until they make it again, on the sheet as it is now, or let it go.
 */

import { sameValue } from 'kithtown/saving'
import { useSyncExternalStore } from 'react'
import { noteFold, onMade, stoodBack } from './madeHere'
import { dropAside, onSetAside, openQuestions, refusedEdits, SetAside, stillAside } from './outbox'
import { units } from './units'
import type { Question, RefusedEdit } from './waitingEdits'

/** The refused edits as they stand, oldest first. */
export function useRefusedEdits(): readonly RefusedEdit[] {
  return useSyncExternalStore(onSetAside, refusedEdits)
}

/** The values changed in two places that the player has not settled. */
export function useOpenQuestions(): readonly Question[] {
  return useSyncExternalStore(onSetAside, openQuestions)
}

type Aside = RefusedEdit | Question

/**
 * Make an edit set aside again, as a new one on the sheet as held now
 * (`patchOn` answers what of it to write there: `refusedPatch`), and let the
 * old one go once it lands; not taken again, it rejects and stays. One another
 * tab has answered is left as that tab did.
 */
export async function applyAgain<E extends Aside>(
  edit: E,
  patchOn: (edit: E, now: Readonly<Record<string, unknown>>) => Record<string, unknown>
): Promise<void> {
  const { unit, op } = edit
  if (!(await stillAside(op.id))) return
  const patch = patchOn(edit, (units.get(unit, op.unitId) ?? {}) as Record<string, unknown>)
  let again: string | undefined
  const stop = onMade(made => {
    if (made.unitId === op.unitId && made.source === op.source) again ??= made.id
  })
  try {
    await units.update(unit, op.unitId, patch, { kind: op.kind, source: op.source })
  } catch (err) {
    // What did not land is set aside anew, and stands for this one.
    if (err instanceof SetAside && !('ask' in edit)) await dropAside(op.id)
    throw err
  } finally {
    stop()
  }
  // What it was made for stands again, under the new edit.
  if (again !== undefined) {
    noteFold(op.id, again)
    stoodBack([op.id], false)
  }
  // The same value may have been asked about again, under the same id.
  const open = openQuestions().find(each => each.op.id === op.id)
  if (open === undefined || ('ask' in edit && sameValue(open.ask, edit.ask))) await dropAside(op.id)
}
