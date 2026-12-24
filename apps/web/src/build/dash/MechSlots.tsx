/** A mech's three budgets as one line, where its sheet is one column: "Systems 7/7, Modules 3/3", then its cargo. */

import { STAT_LABELS } from 'salvageunion-reference'
import { RuleBreakMark, StatMeaning, StripNote } from '../../components/app'
import { buildDashCopy } from '../../messages/build-dash'
import type { MechSheetModel } from '../sheet/mechSheet.model'
import { overSlots } from '../sheet/mechSlots.model'

type Budget = { statKey: string; label: string; used: number; max: number; over: boolean }

function Count({ statKey, label, used, max, over }: Budget) {
  return (
    <span className="su-marks__count" data-over={over ? '' : undefined}>
      <StatMeaning statKey={statKey}>{buildDashCopy('slotsOf', { label, used, max })}</StatMeaning>
      {over && <RuleBreakMark />}
    </span>
  )
}

export function MechSlots({
  capacity,
  cargo
}: {
  capacity: MechSheetModel['capacity']
  cargo: { used: number; cap: number; over: boolean }
}) {
  const { systemSlotsUsed, systemSlotsMax, moduleSlotsUsed, moduleSlotsMax, asPrinted } = capacity
  return (
    <StripNote
      wide
      label={buildDashCopy('slotsLabel')}
      value={
        <span className="su-marks__counts">
          <Count
            statKey="systemSlots"
            label={buildDashCopy('systems')}
            used={systemSlotsUsed}
            max={systemSlotsMax}
            over={overSlots(systemSlotsUsed, systemSlotsMax, asPrinted, 'systems')}
          />
          <Count
            statKey="moduleSlots"
            label={buildDashCopy('modules')}
            used={moduleSlotsUsed}
            max={moduleSlotsMax}
            over={overSlots(moduleSlotsUsed, moduleSlotsMax, asPrinted, 'modules')}
          />
        </span>
      }
      action={
        <Count
          statKey="cargoCapacity"
          label={STAT_LABELS.cargoCapacity.short}
          used={cargo.used}
          max={cargo.cap}
          over={cargo.over}
        />
      }
    />
  )
}
