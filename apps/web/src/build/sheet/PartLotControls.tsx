/**
 * PartLotControls — what a stored System or Module can do from its lot, on
 * either side of the mech ⇄ crawler boundary: Repair while it is Damaged (it
 * may not be mounted, Core Book p.249), then Fit, which mounts it on the Mech
 * and takes the lot out of its hold, with the way back.
 */

import type { CargoLot } from 'game-domain/schemas/cargoLot'
import { Button } from '../../components/index'
import { partEntity } from '../../lib/cargo/partLots'
import { reportCargo } from '../../lib/cargo/reportCargo'
import type { HoldSide, UseCargoResult } from '../../lib/cargo/useCargo'
import { buildSheetCopy } from '../../messages/build-sheet'
import { RepairControl } from './MechItemMini'
import { ruleBreakToast } from './ruleBreakToast.model'
import { undoToast } from './undoToast.model'

export function PartLotControls({
  lot,
  side,
  cargo,
  linked
}: {
  lot: CargoLot
  side: HoldSide
  cargo: UseCargoResult
  /** Whether the other side of the boundary is linked. */
  linked: boolean
}) {
  const entity = lot.part ? partEntity(lot.part) : null
  if (lot.part === undefined || entity === null) return null

  if (lot.part.damaged) {
    return (
      <RepairControl
        entity={entity}
        scrapPool={side === 'crawler' || linked ? cargo.state.scrapPool : null}
        scrapPoolLocked={cargo.crawlerLocked}
        onRepair={(payFromTl, cost) => reportCargo(cargo.repairLot(lot.id, side, payFromTl, cost))}
      />
    )
  }

  const disabledReason =
    side === 'mech' ? null : linked ? cargo.crawlerLocked : buildSheetCopy('noMechToFitTo')

  function fit() {
    const fitted = cargo.fit(lot.id, side)
    reportCargo(fitted)
    // The line belongs to the sheet it is pressed on, and leaves with it.
    const sheet = side === 'crawler' ? cargo.bayId : cargo.carrierId
    void fitted.then(result => {
      if (!result.ok || sheet === null) return
      undoToast(
        buildSheetCopy('fittedName', { name: lot.name }),
        () => reportCargo(cargo.unfit(lot, side)),
        sheet,
        // Its Undo steps the sheet's history, so Ctrl+Z then goes one change further back.
        { stack: true, wrote: result.wrote ?? {} }
      )
      ruleBreakToast(sheet, result.breaks ?? [], { besideActions: true })
    })
  }

  return (
    <Button
      variant="pencil"
      size="mini"
      disabled={disabledReason !== null}
      title={disabledReason ?? buildSheetCopy('fitToMech', { name: lot.name })}
      aria-label={buildSheetCopy('fitName', { name: lot.name })}
      onClick={fit}
    >
      {buildSheetCopy('fit')}
    </Button>
  )
}
