/**
 * PlayChassisRepair — the repair Restore left for later: a Chassis above the
 * crawler's Tech Level is paid for in Scrap (Workshop Manual p.221), so where
 * the step was taken without it, it is still here to take, with its price.
 */

import { RESTORE_STEP_NAME } from 'game-domain/rules/downtime'
import type { Mech } from 'game-domain/schemas/mech'
import { Button, toast } from '../components/index'
import { runWrite } from '../lib/runWrite'
import { componentsCopy } from '../messages/components'
import { playDowntimeCopy } from '../messages/play-downtime'
import { PLAY_TXN } from '../replica/provenance'
import { chassisRepair, restoreTechLevel } from './chassisRepair.model'
import { mechTakeBack, takeStepBack } from './downtimeUndo.model'
import type { StepPlanInput } from './playDowntime.model'
import { recordPlayChange } from './playRolls.model'
import type { PlayActions } from './usePlayActions'

export function PlayChassisRepair({
  input: { stepName, mech, pilot, crawler, pilotCrawlerTl },
  store,
  canWrite
}: {
  input: StepPlanInput
  store: PlayActions['store']
  canWrite: boolean
}) {
  if (stepName !== RESTORE_STEP_NAME || mech === null) return null
  const owedOn = (now: Mech) =>
    chassisRepair(now, pilot, crawler, restoreTechLevel(crawler, pilotCrawlerTl))
  const owed = owedOn(mech)
  if (owed === null) return null

  function repair(id: string) {
    const was = store.get('mech', id)
    const patch = was && owedOn(was)?.patch
    if (!patch) return
    const said = playDowntimeCopy('chassisRepaired', { mech: was.name })
    runWrite(
      () => store.update('mech', id, patch, PLAY_TXN),
      () => {
        recordPlayChange(said)
        toast(said, {
          id: `chassis-repair:${id}`,
          action: {
            label: componentsCopy('undo'),
            onClick: () => takeStepBack(store, null, mechTakeBack(was, patch))
          }
        })
      }
    )
  }

  return (
    <div className="su-play-resolve">
      <p className="su-play-act__need">{playDowntimeCopy('chassisRepairDue', owed.due)}</p>
      <div>
        <Button size="compact" disabled={!canWrite} onClick={() => repair(mech.id)}>
          {playDowntimeCopy('repairTheChassis')}
        </Button>
      </div>
    </div>
  )
}
