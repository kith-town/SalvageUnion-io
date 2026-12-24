/**
 * SheetModeToggle — a sheet's Edit (`sheetMode.model.ts`, ADR-066): one page
 * per unit, read until Edit is pressed. Edit is one button that says what
 * pressing it does, Edit and then Done, never a second thing called "Sheet"
 * beside the Sheet tab.
 */

import { Button } from '../../components/index'
import { buildSheetCopy } from '../../messages/build-sheet'
import type { SheetMode } from './sheetMode.model'

export function SheetModeToggle({ mode }: { mode: SheetMode }) {
  return (
    <Button
      size="compact"
      className="su-page-action"
      data-sheet-edit={mode.editing ? 'on' : 'off'}
      onClick={() => mode.setEditing(!mode.editing)}
    >
      {buildSheetCopy(mode.editing ? 'done' : 'edit')}
    </Button>
  )
}
