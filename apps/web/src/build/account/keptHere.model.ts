/**
 * What this browser keeps for the signed-in player, as the kit's sign-out
 * (`signOutHere`) reads it: the replica with its waiting edits, a
 * Campaign plan no save has landed, and the wizard drafts. Every sign-out goes through `useSignOut`.
 */

import { ENTITY_KINDS } from 'game-domain/entityKinds'
import { pilotLabelOf } from 'game-domain/pilotLabel'
import type { KeptHere } from 'kithtown/ui/sign-out'
import { clearAccountHint } from '../../lib/accountHint'
import { myPerson } from '../../lib/auth/session'
import { localStore } from '../../lib/safeLocalStorage'
import { wizardDrafts } from '../../lib/wizard/draftSummary'
import { clearWizardDraft, readWizardDraft, wizardDraftKey } from '../../lib/wizard/wizardDraft'
import { buildAccountCopy } from '../../messages/build-account'
import {
  forgetOutbox,
  openQuestions,
  refusedEdits,
  sendAllWaiting,
  waitingUnits
} from '../../replica/outbox'
import { dropFromDevice } from '../../replica/persist'
import { forgetPlans, plansWaiting, sendPlansWaiting } from '../../replica/planDesk'
import { row } from '../../replica/replica'
import { writesInFlight, writesSettled } from '../../replica/unsaved'
import { deletesWaiting, dropHeldDeletes, writeHeldDeletes } from '../shelves/heldDeletes.model'

/** A unit by its own name, or its kind while it has none. */
export function unitName({ unit, id }: Awaited<ReturnType<typeof waitingUnits>>[number]): string {
  const held = row(unit, id) as { name?: string; callsign?: string } | null
  return (unit === 'pilot' ? pilotLabelOf(held ?? {}) : held?.name) || unit
}

/**
 * The account's units, on the device and in the outbox (`replica/persist.ts`).
 * A refused edit or a question the player has not answered is named too:
 * signing out takes it.
 */
function units(): KeptHere {
  return {
    unsaved: async () => [
      ...(await waitingUnits()).map(unitName),
      ...(writesInFlight() ? [buildAccountCopy('changeOnItsWay')] : []),
      ...refusedEdits().map(edit => buildAccountCopy('changeDeclined', { reason: edit.refused })),
      ...openQuestions()
        .filter(({ unit, op }) => row(unit, op.unitId) !== null)
        .map(({ unit, op }) =>
          buildAccountCopy('changeAsked', { name: unitName({ unit, id: op.unitId }) })
        )
    ],
    send: () => Promise.all([sendAllWaiting(), writesSettled()]),
    clear: async () => {
      forgetOutbox()
      // Awaited, so a page left right after (`SignOutHandoff`) leaves none of it.
      await dropFromDevice()
    }
  }
}

/** The builds not finished yet, one a kind: only ever in this browser. */
const drafts: KeptHere = {
  unsaved: () => {
    const npc = readWizardDraft<{ name?: unknown }>(wizardDraftKey('npc'))
    const names = wizardDrafts().map(draft => draft.label)
    if (npc !== null)
      names.push(
        typeof npc.name === 'string' && npc.name.trim() !== ''
          ? npc.name.trim()
          : buildAccountCopy('draftNpc')
      )
    return names.map(name => buildAccountCopy('draftKept', { name }))
  },
  clear: () => {
    for (const kind of ENTITY_KINDS) clearWizardDraft(wizardDraftKey(kind))
  }
}

/** What a Mediator typed in a Game's Prep and no save has landed (`planDesk.ts`). */
const plans: KeptHere = {
  unsaved: () => (plansWaiting(myPerson()) > 0 ? [buildAccountCopy('planUnsaved')] : []),
  send: () => sendPlansWaiting(myPerson()),
  clear: forgetPlans
}

/** Patterns deleted whose notice still offers Undo: written now, while there is a session to. */
const deletes: KeptHere = {
  unsaved: () => (deletesWaiting() > 0 ? [buildAccountCopy('changeOnItsWay')] : []),
  send: writeHeldDeletes,
  clear: dropHeldDeletes
}

/** Who the SRD's bar shows, and the Game the home names. */
const hint: KeptHere = {
  unsaved: () => [],
  clear: () => clearAccountHint(localStore())
}

/** What one sign-out looks at, sends and clears; fresh for each. */
export const keptHere = (): readonly KeptHere[] => [deletes, units(), plans, drafts, hint]

/** The same with nothing to ask about: the account they would be saved to is gone. */
export const keptForNobody = (): readonly KeptHere[] =>
  keptHere().map(({ clear }) => ({ unsaved: () => [], clear }))
