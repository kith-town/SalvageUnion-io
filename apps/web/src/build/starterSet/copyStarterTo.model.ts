/**
 * A book build copied and said so, for every place that offers it: the sheet's
 * "Make a copy" (`CopyStarterMenu`) and the Starter Kit's last step
 * (`StarterKit`). The notice names what came and carries an Undo (r5 B18), and
 * the player lands on the copy in Sheet mode: a fresh copy is read before it is
 * edited (r5 C13).
 */

import type { SheetKind } from 'game-domain/entityKinds'
import { sheetPath } from 'game-domain/entityKinds'
import { toast } from '../../components/index'
import { failureMessage } from '../../lib/connection/useServerAction'
import type { moveDestinations } from '../../lib/games/gameRoster'
import {
  copyStarter,
  copyStarterPilot,
  starterMechOf,
  undoCopies
} from '../../lib/starterSet/copyStarter'
import {
  rosterOf,
  STARTER_SET_PUBLISHER,
  starterRoster
} from '../../lib/starterSet/starterTemplates'
import { buildStarterSetCopy } from '../../messages/build-starter-set'
import { useSheetModeStore } from '../sheet/sheetMode.model'

export type StarterDestination = ReturnType<typeof moveDestinations>[number]

/** Copy one build, a pilot with their mech, into `target`, and open it. */
export async function copyStarterTo(
  build: { kind: SheetKind; templateId: string; name: string },
  target: StarterDestination,
  go: (path: string) => void,
  /** False once the player has left the page they copied from: they stay where they went. */
  stillHere: () => boolean = () => true
): Promise<void> {
  const { kind, templateId, name } = build
  // A pilot's copy is the pair the book lists: the pilot and their mech.
  const mech = kind === 'pilot' ? starterMechOf(templateId) : null
  const what = mech === null ? name : buildStarterSetCopy('pilotAndMech', { name, mech: mech.name })
  const to = target.container
  // "your Training Bay" in a sentence (glossary §2); a Game by its name.
  const where = to.kind === 'shelf' ? buildStarterSetCopy('yourTrainingBay') : target.label
  try {
    const copy =
      kind === 'pilot'
        ? await copyStarterPilot(templateId, to)
        : { ...(await copyStarter(kind, templateId, to)), mech: null }
    const made = [
      { kind, id: copy.id },
      ...(copy.mech === null ? [] : [{ kind: 'mech' as const, id: copy.mech.id }])
    ]
    toast.success(buildStarterSetCopy('copiedTo', { name: what, label: where }), {
      description: buildStarterSetCopy('staysAsPublished', {
        roster: (rosterOf(templateId) ?? starterRoster('starter-set')).name,
        name,
        publisher: STARTER_SET_PUBLISHER
      }),
      action: {
        label: buildStarterSetCopy('undo'),
        onClick: () => void undoCopy(made, copy.id, what)
      }
    })
    if (!stillHere()) return
    // Land on the copy, in Sheet mode: it is the build they came for.
    useSheetModeStore.getState().setEditing(false)
    go(sheetPath(kind, copy.id))
  } catch (err) {
    toast.error(failureMessage(err, buildStarterSetCopy('notCopied', { name })))
  }
}

/** Take the copy away again, and step back off its sheet where the copy opened it. */
async function undoCopy(made: { kind: SheetKind; id: string }[], id: string, what: string) {
  await undoCopies(made)
  toast.success(buildStarterSetCopy('copyUndone', { name: what }))
  if (window.location.pathname.endsWith(`/${id}`)) window.history.back()
}
