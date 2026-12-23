/**
 * A Mech's whole loadout written at once (another Chassis, its pattern brought
 * in), made from the Mech as it is when its turn comes: a mark still on its way
 * to a part is on the loadout the swap reads, never written over by it.
 */

import type { Mech } from 'game-domain/schemas/mech'
import type { SheetPatch } from './sheetViewProps.model'

/**
 * Write what `make` makes of the Mech, then `say` what was written with the way
 * back: the write that puts back what those fields held. Said once the write is
 * out, for a toast's Undo leaves as the sheet's next write starts (`undoToast`).
 */
export function swapLoadout(
  patch: SheetPatch,
  make: (now: Mech) => Partial<Mech>,
  say: (wrote: Partial<Mech>, undo: () => void) => void
): void {
  patch(current => {
    const now = current as Mech
    const wrote = make(now)
    const before = Object.fromEntries(
      Object.keys(wrote).map(field => [field, now[field as keyof Mech]])
    ) as Partial<Mech>
    queueMicrotask(() => say(wrote, () => patch(() => before)))
    return wrote
  })
}
