/**
 * What this browser keeps for the signed-in player, as the kit's sign-out
 * (`signOutHere`) reads it: the replica with its waiting edits, and the wizard
 * drafts. Every sign-out goes through `useSignOut`.
 */

import { ENTITY_KINDS } from 'game-domain/entityKinds'
import { pilotLabelOf } from 'game-domain/pilotLabel'
import type { KeptHere } from 'kithtown/ui/sign-out'
import { clearAccountHint } from '../../lib/accountHint'
import { localStore } from '../../lib/safeLocalStorage'
import { wizardDrafts } from '../../lib/wizard/draftSummary'
import { clearWizardDraft, readWizardDraft, wizardDraftKey } from '../../lib/wizard/wizardDraft'
import { buildAccountCopy } from '../../messages/build-account'
import { forgetOutbox, sendAllWaiting, waitingUnits } from '../../replica/outbox'
import { dropFromDevice } from '../../replica/persist'
import { row } from '../../replica/replica'
import { writesInFlight, writesSettled } from '../../replica/unsaved'

/** A unit by its own name, or its kind while it has none. */
function unitName({ unit, id }: Awaited<ReturnType<typeof waitingUnits>>[number]): string {
  const held = row(unit, id) as { name?: string; callsign?: string } | null
  return (unit === 'pilot' ? pilotLabelOf(held ?? {}) : held?.name) || unit
}

/**
 * The account's units, on the device and in the outbox (`replica/persist.ts`).
 * An edit refused while signing out is named too: the page is about to be
 * left, so its toast (`SyncProvider`) might not be read.
 */
function units(): KeptHere {
  const declined: string[] = []
  return {
    unsaved: async () => [
      ...(await waitingUnits()).map(unitName),
      ...(writesInFlight() ? [buildAccountCopy('changeOnItsWay')] : []),
      ...declined.map(reason => buildAccountCopy('changeDeclined', { reason }))
    ],
    send: () => Promise.all([sendAllWaiting(reason => declined.push(reason)), writesSettled()]),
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

/** Who the SRD's bar shows, and the Game the home names. */
const hint: KeptHere = {
  unsaved: () => [],
  clear: () => clearAccountHint(localStore())
}

/** What one sign-out looks at, sends and clears; fresh for each. */
export const keptHere = (): readonly KeptHere[] => [units(), drafts, hint]

/** The same with nothing to ask about: the account they would be saved to is gone. */
export const keptForNobody = (): readonly KeptHere[] =>
  keptHere().map(({ clear }) => ({ unsaved: () => [], clear }))
