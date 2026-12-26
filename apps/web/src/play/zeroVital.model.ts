/** A unit at 0 is Down (r5 A1), and what a Mech can no longer do. */

import { mechHasCondition } from 'game-domain/rules/crewStatus'
import type { Mech } from 'game-domain/schemas/mech'

/** Whether a vital stands at 0: a unit Down (r5 A1). An unset one reads full. */
export function isDown(current: number | null | undefined): boolean {
  return current === 0
}

/** Whether the mech can act at all: not Down, Destroyed, nor Shut down, which "cannot be used in any way". */
export function mechCanAct(mech: Mech): boolean {
  return !(
    isDown(mech.currentSP) ||
    mechHasCondition(mech, 'Shutdown') ||
    mechHasCondition(mech, 'Destroyed')
  )
}
