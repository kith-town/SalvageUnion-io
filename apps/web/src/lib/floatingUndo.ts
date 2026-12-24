/**
 * Whether a sheet's floating Undo is on show (`SheetFloats`). It takes back
 * whatever was changed last, so while it is there a change's own line only
 * says what changed: an Undo on it too could mean another change. Anywhere
 * else (a sheet offline, the Builder's lists, Prep) the line keeps its Undo.
 */

let afloat = 0

/** A floating Undo is on show, until the answer is called. */
export function holdFloatingUndo(): () => void {
  afloat += 1
  return () => {
    afloat -= 1
  }
}

/** Whether a line leaves Undo to the floating one. */
export const hasFloatingUndo = (): boolean => afloat > 0
