/**
 * A sheet's floating Undo and Roll, at the window's bottom right on its own
 * page: Undo takes this tab's last change back (as Ctrl+Z does) and stands
 * only while there is one; Roll throws the d20 every check rolls, on the Core
 * Mechanic, and says where it landed in the roll's toast (EDL R8).
 *
 * Play has dice and an Undo of its own, so a sheet shown inside it has none.
 */

import { useCallback, useContext, useRef } from 'react'
import type { RefObjectTable } from 'salvageunion-reference'
import { plainTraitText, resultForTable, SalvageUnionReference } from 'salvageunion-reference'
import {
  Button,
  dieForTable,
  digestRollTable,
  rollRangeLabel,
  toast,
  toastRoll
} from '../../components/index'
import { buildSheetCopy } from '../../messages/build-sheet'
import { CORE_MECHANIC_TABLE } from '../../play/tables.model'
import { useSheetEmbed } from './sheetEmbed.model'
import { SheetOwnsPage } from './sheetTab.model'
import type { useSheetUndo } from './sheetUndo.model'

async function rollCoreMechanic(): Promise<void> {
  try {
    const roll = (await dieForTable(CORE_MECHANIC_TABLE))()
    // `dieForTable` has loaded the tables it names.
    const table = SalvageUnionReference.RollTables.getByName(CORE_MECHANIC_TABLE)?.table as
      | RefObjectTable
      | undefined
    const key = table && resultForTable(table, roll).key
    const row = table && digestRollTable(table).find(each => each.key === key)
    toastRoll({
      table: CORE_MECHANIC_TABLE,
      roll,
      ...(row ? { range: rollRangeLabel(row.key) } : {}),
      ...(row?.label ? { label: row.label } : {}),
      text: row ? plainTraitText(row.value) : ''
    })
  } catch {
    toast.error(buildSheetCopy('rollFailed'))
  }
}

export type SheetFloatsProps = {
  /** The sheet's Undo; null where no change can be written now. */
  undo: Pick<ReturnType<typeof useSheetUndo>, 'standing' | 'next' | 'undoLast'> | null
}

export function SheetFloats({ undo }: SheetFloatsProps) {
  const ownsPage = useContext(SheetOwnsPage)
  const embed = useSheetEmbed()
  const roll = useRef<HTMLButtonElement>(null)
  // Pressed for the last change, Undo leaves with the focus: Roll beside it takes it.
  const handOver = useCallback((button: HTMLButtonElement | null) => {
    if (button === null) return undefined
    return () => {
      if (document.activeElement === button) roll.current?.focus()
    }
  }, [])
  if (!ownsPage || embed !== null) return null
  return (
    <div className="su-sheet-floats" data-print="hide">
      {undo?.standing && (
        <Button
          ref={handOver}
          className="su-sheet-float"
          title={
            undo.next
              ? buildSheetCopy('undoNamed', { what: undo.next })
              : buildSheetCopy('undoLastChange')
          }
          onClick={() => void undo.undoLast()}
        >
          {buildSheetCopy('undo')}
        </Button>
      )}
      <Button
        ref={roll}
        variant="primary"
        className="su-sheet-float"
        title={buildSheetCopy('rollCoreMechanic')}
        onClick={() => void rollCoreMechanic()}
      >
        {buildSheetCopy('roll')}
      </Button>
    </div>
  )
}
