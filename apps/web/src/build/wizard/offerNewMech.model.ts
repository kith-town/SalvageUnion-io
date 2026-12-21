/**
 * A Mech just made in a Game whose maker's one Pilot there already flies one
 * (a premade, say): it is not swapped in unasked, but a notice offers it to
 * that Pilot in one press, so it is never left standing under "Mechs with no
 * pilot" for its maker to work out.
 */

import { pilotLabel } from 'game-domain/pilotLabel'
import type { Pilot } from 'game-domain/schemas/pilot'
import { toast } from '../../components/index'
import { failureMessage } from '../../lib/connection/useServerAction'
import { assignLink } from '../../lib/links/assignLink'
import { buildWizardCopy } from '../../messages/build-wizard'

export function offerNewMechToPilot(mech: { id: string; name: string }, pilot: Pilot): void {
  const give = () =>
    assignLink({ type: 'mech', id: mech.id }, { type: 'pilot', id: pilot.id }).then(
      () => {
        toast.success(
          buildWizardCopy('mechAssignedTo', { mech: mech.name, pilot: pilotLabel(pilot) })
        )
      },
      (err: unknown) => {
        toast.error(failureMessage(err, buildWizardCopy('mechNotPaired')))
      }
    )
  toast.message(buildWizardCopy('mechHasNoPilotYet', { mech: mech.name }), {
    action: {
      label: buildWizardCopy('giveToPilot', { pilot: pilotLabel(pilot) }),
      onClick: () => void give()
    }
  })
}
