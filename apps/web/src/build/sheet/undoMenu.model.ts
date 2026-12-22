import type { HeaderMenuItem } from '../../components/index'
import { buildSheetCopy } from '../../messages/build-sheet'
import type { useSheetUndo } from './sheetUndo.model'

/**
 * The More actions menu's Undo and Redo: one change back at a time, as Ctrl+Z
 * does (r4 E3), naming what it takes back once the log has said (r6 E15);
 * what was just undone stays in reach until the next change (r7 G8).
 */
export function undoMenuItems(
  undo: Pick<ReturnType<typeof useSheetUndo>, 'next' | 'redoNext' | 'undoLast' | 'redoLast'>,
  blocked: boolean
): HeaderMenuItem[] {
  return [
    {
      id: 'undo',
      label: undo.next
        ? buildSheetCopy('undoNamed', { what: undo.next })
        : buildSheetCopy('undoLastChange'),
      onSelect: blocked ? undefined : () => void undo.undoLast()
    },
    ...(undo.redoNext
      ? [
          {
            id: 'redo',
            label: undo.redoNext.what
              ? buildSheetCopy('redoNamed', { what: undo.redoNext.what })
              : buildSheetCopy('redoLastChange'),
            onSelect: blocked ? undefined : () => undo.redoLast()
          }
        ]
      : [])
  ]
}
