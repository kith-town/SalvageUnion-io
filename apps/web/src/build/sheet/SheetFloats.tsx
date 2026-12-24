/**
 * A sheet's floating Undo and Roll, at the window's bottom right on its own
 * page (`SheetRoll`), over the footer at the page's end (`Afloat`): Undo takes this tab's last change back (as Ctrl+Z does)
 * and stands only while there is one; Roll opens the three steps.
 */

import { useCallback, useEffect, useRef } from 'react'
import { Button } from '../../components/index'
import { holdFloatingUndo } from '../../lib/floatingUndo'
import { buildSheetCopy } from '../../messages/build-sheet'
import { Afloat } from '../../shell/Afloat'
import type { useSheetUndo } from './sheetUndo.model'

export type SheetFloatsProps = {
  /** The sheet's Undo; null where no change can be written now. */
  undo: Pick<ReturnType<typeof useSheetUndo>, 'standing' | 'next' | 'undoLast'> | null
}

export function SheetFloats({ undo, onRoll }: SheetFloatsProps & { onRoll: () => void }) {
  const roll = useRef<HTMLButtonElement>(null)
  // The one Undo on the sheet: a change's own line says only what changed.
  const offered = undo !== null
  useEffect(() => (offered ? holdFloatingUndo() : undefined), [offered])
  // Pressed for the last change, Undo leaves with the focus: Roll beside it takes it.
  const handOver = useCallback((button: HTMLButtonElement | null) => {
    if (button === null) return undefined
    return () => {
      if (document.activeElement === button) roll.current?.focus()
    }
  }, [])
  return (
    <Afloat>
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
        <Button ref={roll} variant="primary" className="su-sheet-float" onClick={onRoll}>
          {buildSheetCopy('roll')}
        </Button>
      </div>
    </Afloat>
  )
}
