import type { Mech } from 'game-domain/schemas/mech'
import { pinFor } from 'salvageunion-reference/rules'
import { heatDangerFrom } from '../../components/app'
import type { PhoneVital, VitalLimit } from '../../components/index'
import { changeUndoToast } from '../../lib/changeUndoToast'
import { buildSheetCopy } from '../../messages/build-sheet'
import type { DueRoll } from '../roll/rollContext.model'
import type { MechSheetModel } from '../sheet/mechSheet.model'
import type { MechSheetActions } from '../sheet/mechSheetActions.model'
import { SHEET_VITALS, vitalName } from '../sheet/sheetVitals.model'

/**
 * A mech's three vitals as rows (SP, EP, Heat), named from the one vitals map
 * (R11) and written with one Undo toast a change (K5). In Edit each max is a
 * field with its provenance and its revert.
 */
export function mechVitalRows({
  mech,
  model,
  actions,
  writes,
  edit = false,
  atZero,
  atFullHeat
}: {
  mech: Mech
  model: MechSheetModel
  actions: MechSheetActions
  writes: boolean
  edit?: boolean
  /** The roll that is due at 0 SP, and at full Heat. */
  atZero?: DueRoll | undefined
  atFullHeat?: DueRoll | undefined
}): PhoneVital[] {
  const change = (field: 'currentSP' | 'currentEP' | 'currentHeat', label: string, from: number) =>
    writes
      ? (next: number) => {
          actions.patchMech({ [field]: next })
          changeUndoToast({
            id: `mech:${mech.id}:${field}`,
            label,
            from,
            to: next,
            undo: value => actions.patchMech({ [field]: value }),
            sheet: { id: mech.id, field }
          })
        }
      : undefined
  const { maxSP, maxEP, heatCap } = model
  const limits: Partial<Record<'sp' | 'ep' | 'heat', VitalLimit>> = {
    sp: { at: 'floor', word: buildSheetCopy('down'), ...(atZero ? { act: atZero } : {}) },
    ...(heatCap > 0
      ? {
          heat: {
            at: 'ceiling',
            word: buildSheetCopy('full'),
            ...(atFullHeat ? { act: atFullHeat } : {})
          }
        }
      : {})
  }
  const row = (
    key: 'sp' | 'ep' | 'heat',
    field: 'currentSP' | 'currentEP' | 'currentHeat',
    override: 'maxSpOverride' | 'maxEpOverride' | 'maxHeatOverride',
    value: number,
    max: number,
    parts: MechSheetModel['spParts'],
    lines: MechSheetModel['spLines']
  ): PhoneVital => {
    const onChange = change(field, SHEET_VITALS[key].short, value)
    return {
      key,
      label: SHEET_VITALS[key].short,
      name: vitalName(key),
      value,
      max,
      ...(limits[key] ? { limit: limits[key] } : {}),
      ...(key === 'heat' && max > 0 ? { danger: heatDangerFrom(max) } : {}),
      ...(onChange ? { onChange } : {}),
      ...(edit
        ? {
            maxEdit: {
              onMaxChange: (next: number) =>
                actions.overrideMechMax({ [override]: pinFor(next, parts) }),
              breakdown: parts,
              provenance: lines,
              onRevertOverride: () => actions.overrideMechMax({ [override]: undefined })
            }
          }
        : {})
    }
  }
  return [
    row('sp', 'currentSP', 'maxSpOverride', model.currentSP, maxSP, model.spParts, model.spLines),
    row('ep', 'currentEP', 'maxEpOverride', model.currentEP, maxEP, model.epParts, model.epLines),
    row(
      'heat',
      'currentHeat',
      'maxHeatOverride',
      model.currentHeat,
      heatCap,
      model.heatParts,
      model.heatLines
    )
  ]
}
