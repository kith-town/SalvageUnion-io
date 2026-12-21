/**
 * The sheet ⋯ menu's Delete. A Training Bay unit asks nothing: its notice
 * undoes it (r5 D9, r6 E3, `undoesDelete`). One in a Game asks first through
 * the page's one confirm, which names the Game it leaves for everyone (why no
 * Undo could put it back) and a pilot's Mech.
 */
import type { SheetKind } from 'game-domain/entityKinds'
import type { HeaderMenuItem } from '../../components/index'
import type { Confirm } from '../../components/shared/useConfirm'
import { failedToast } from '../../lib/connection/failedToast'
import { keptMech } from '../../lib/copiedToast'
import { ROW_ACTION_COPY } from '../../lib/games/rowActionCopy'
import { buildSheetCopy } from '../../messages/build-sheet'
import { libGamesCopy } from '../../messages/lib-games'

type Units = NonNullable<Parameters<typeof keptMech>[2]>

export function sheetDeleteItem(
  sheet: { kind: SheetKind; id: string; name: string; inGame: boolean },
  units: Units,
  confirm: Confirm,
  leave: () => void,
  writable: (run: () => void) => (() => void) | undefined
): HeaderMenuItem {
  const { kind, id, name, inGame } = sheet
  const undoable = !inGame
  const run = (): void =>
    undoable
      ? void import('../mech/deleteMech.model')
          .then(m => m.deleteUnitNow(kind, id))
          .then(leave, err => failedToast(err, libGamesCopy('deleteFailed', { name }), run))
      : confirm({
          ...ROW_ACTION_COPY.deleteFromGame(name, keptMech(kind, id, units)),
          onConfirm: async () => {
            await units.delete(kind, id)
            leave()
          }
        })
  return {
    id: 'delete',
    label: buildSheetCopy(undoable ? 'deleteNow' : 'delete'),
    tone: 'danger',
    onSelect: writable(run)
  }
}
