/**
 * destroyedUndoToast — cycling an item's status badge onto
 * 'destroyed' mid-combat is jarring when it's a mis-tap, so the write goes
 * through immediately (the player stays in control per ADR-007) but a toast
 * says so, with an Undo that restores the previous condition where the sheet
 * has no floating one (`lib/floatingUndo`).
 *
 * It shows in the document's one toaster (`toast.ts`), placed app-wide by
 * `ToasterMount` in routes/__root.tsx.
 */

import { toast } from '../../components/index'
import { hasFloatingUndo } from '../../lib/floatingUndo'
import { buildSheetCopy } from '../../messages/build-sheet'
import { componentsCopy } from '../../messages/components'

export function destroyedUndoToast(itemName: string, undo: () => void) {
  toast(
    buildSheetCopy('markedDestroyed', { name: itemName }),
    hasFloatingUndo() ? {} : { action: { label: componentsCopy('undo'), onClick: undo } }
  )
}
