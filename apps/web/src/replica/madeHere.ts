/** The changes this tab made, by op id: what its sheets' Ctrl+Z and floating Undo may take back (r5 C2). */

import type { OpInput } from 'game-domain/ops/applyOp'
import { SHEET_AUTO } from './provenance'

const madeHere = new Set<string>()

/** Note an op as this tab's, but for one the app made by itself (`SHEET_AUTO`). */
export function noteMade(op: OpInput): void {
  if (op.source !== SHEET_AUTO.source) madeHere.add(op.id)
}

/** Whether this tab made the op (a Change Log change's id). */
export const madeInThisTab = (opId: string): boolean => madeHere.has(opId)

/** Whether this tab has made any change at all. */
export const madeAnyInThisTab = (): boolean => madeHere.size > 0
