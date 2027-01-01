import type { EntityKind } from 'game-domain/entityKinds'
import type { Op as DomainOp, OpInput, Unit } from 'game-domain/ops/applyOp'
import type { OpState } from 'game-domain/ops/opState'
import type { ChangeLogKind } from 'game-domain/schemas/changeLog'
import type { ApplyOp as KitApplyOp, LogRow } from 'kithtown/saving'
import { GM_EDIT } from 'kithtown/saving'

/**
 * ADR-063's op contract, as the rooms take it. `applyOp` itself is
 * `game-domain/ops/applyOp`; a room is handed it rather than importing
 * it, so a room's tests can pin its answer and the room never decides a
 * merge on its own.
 */

export type { OpInput, OpState, Unit }

/** An op as a room stores it. */
export type Op = DomainOp

export type ApplyOp = KitApplyOp<EntityKind>

/**
 * A Mediator's op on a player's sheet is stored with its source after this, and the room alone
 * writes it: `gm-edit:live-sheet`.
 */
const GM_EDIT_PREFIX = `${GM_EDIT}:`
export const asGmEdit = (source: string): string => `${GM_EDIT_PREFIX}${source}`
/** A stored source, and whether it was a GM edit. */
export const readSource = (stored: string): { source: string; gmEdit: boolean } => {
  const gmEdit = stored.startsWith(GM_EDIT_PREFIX)
  return { gmEdit, source: gmEdit ? stored.slice(GM_EDIT_PREFIX.length) : stored }
}

/** One field's change as the Change Log drawer reads it (`changeLog.forEntity`). */
export type EntityLogRow = LogRow<ChangeLogKind>

/** A unit's Change Log from its ops: the newest page of it. */
export { entityLog } from 'kithtown/saving'
