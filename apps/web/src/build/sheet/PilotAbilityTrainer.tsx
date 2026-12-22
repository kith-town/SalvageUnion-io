/**
 * PilotAbilityTrainer — the pilot sheet's Manage Abilities, opened on its own:
 * the sheet's picker, model and writes (`PilotSheetPickers`,
 * `pilotSheet.model.ts`, `pilotSheetActions.model.ts`) with no sheet under
 * them. Play's Downtime action "Spend TP" opens it (play.md §6), so Training
 * Points are spent where the step earned them; the edit is still the Build
 * sheet's, its rule-break line and Undo included. From Spend TP it spends
 * (`spendOnly`, r8 D4): an ability the Pilot cannot afford has its + off, and
 * only its Page's "Add anyway (rule breaking)" learns it, as a house rule.
 */

import type { Pilot } from 'game-domain/schemas/pilot'
import type { UnitsStore } from '../../replica/units'
import { useUnits } from '../../replica/units'
import type { PilotPicker } from './PilotSheetPickers'
import { PilotSheetPickers } from './PilotSheetPickers'
import { usePilotSheetModel } from './pilotSheet.model'
import { usePilotSheetActions } from './pilotSheetActions.model'

type OwnPickerProps = {
  pilot: Pilot
  onClose: () => void
  /** Injectable store, as `PilotSheet`'s. */
  store?: UnitsStore
}

/** One of the sheet's pickers with no sheet under it. */
function OwnPicker({
  pilot,
  onClose,
  store = useUnits,
  ...picks
}: OwnPickerProps & { picker: PilotPicker; spendOnly?: boolean; techLevel?: number }) {
  const storeState = store()
  const fresh = storeState.get('pilot', pilot.id) ?? pilot
  const model = usePilotSheetModel({ pilot: fresh, storeState, picker: picks.picker })
  const actions = usePilotSheetActions({
    pilot: fresh,
    store,
    storeState,
    crawlerTechLevel: model.effectiveCrawlerLevel
  })
  return (
    <PilotSheetPickers
      {...picks}
      onClose={onClose}
      pilot={fresh}
      model={model}
      actions={actions}
      store={store}
    />
  )
}

export function PilotAbilityTrainer({
  spendOnly = false,
  ...rest
}: OwnPickerProps & {
  /** Refuse an ability the Pilot cannot afford but by the rule-breaking add (r8 D4). */
  spendOnly?: boolean
}) {
  return <OwnPicker {...rest} picker="abilities" spendOnly={spendOnly} />
}

/**
 * Manage Equipment on its own, for Play's Downtime step "Obtain Pilot
 * Equipment": it opens on the Crawler's Tech Level and lower (Core Book p.228).
 */
export function PilotEquipmentChooser({
  techLevel,
  ...rest
}: OwnPickerProps & { techLevel: number }) {
  return <OwnPicker {...rest} picker="equipment" techLevel={techLevel} />
}
