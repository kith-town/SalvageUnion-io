/**
 * Ops, the only way a unit's body changes (ADR-063).
 *
 * Platform-neutral on purpose: the client runs `applyOp` to show a result at
 * once, the server of record runs it to decide, and the server's answer wins.
 * It reads nothing but its arguments.
 */

import type { Op as KitOp, OpInput as KitOpInput, Unit as KitUnit } from 'kithtown/saving'
import { createApplyOp } from 'kithtown/saving'
import type { EntityKind } from '../entityKinds'
import type { ChangeLogKind } from '../schemas/changeLog'
import { CrawlerSchema } from '../schemas/crawler'
import { MechSchema } from '../schemas/mech'
import { NpcSchema } from '../schemas/npc'
import { PilotSchema } from '../schemas/pilot'
import { RETIRED_FIELDS, withoutRetired } from '../schemas/retired'

export { diffBodies, isEmptyOp } from 'kithtown/saving'

/** What an author sends: the change and the copy it was made against. */
export type OpInput = KitOpInput<ChangeLogKind>

/**
 * An op as the server stores it; a room stores the same.
 * @public
 */
export type Op = KitOp<ChangeLogKind> & {
  /** The Mediator's words, on a proposal. */
  reason?: string
}

/** A unit as the server holds it: its body, the last op folded in, and when each field last changed. */
export type Unit = KitUnit<EntityKind>

/** The schema each unit kind's body parses with. */
export const UNIT_SCHEMAS = {
  pilot: PilotSchema,
  mech: MechSchema,
  crawler: CrawlerSchema,
  npc: NpcSchema
} as const satisfies Record<EntityKind, unknown>

/**
 * Parse a stored body with its kind's schema, after dropping the fields the
 * app no longer stores (`RETIRED_FIELDS`), so a body saved before one was
 * retired still reads.
 */
export function parseUnit<K extends EntityKind>(
  kind: K,
  body: unknown
): ReturnType<(typeof UNIT_SCHEMAS)[K]['safeParse']> {
  return UNIT_SCHEMAS[kind].safeParse(withoutRetired(kind, body)) as ReturnType<
    (typeof UNIT_SCHEMAS)[K]['safeParse']
  >
}

/** A unit with no op history: an existing body is its unit's snapshot at seq 0. */
export function unitOf(
  kind: EntityKind,
  body: Record<string, unknown>,
  headSeq = 0,
  fieldSeqs: Record<string, number> = {}
): Unit {
  return { kind, body, headSeq, fieldSeqs }
}

/**
 * Apply one op to a unit: the kit's (`kithtown/saving`), with these kinds' schemas. An op may take
 * away only a field the schema defines, or one it retired, so none strips an arbitrary key.
 */
export const applyOp = createApplyOp<EntityKind>({
  parse: (kind, body) => {
    const parsed = parseUnit(kind, body)
    return parsed.success
      ? { ok: true, body: parsed.data as Record<string, unknown> }
      : { ok: false, message: parsed.error.issues[0]?.message ?? 'unknown' }
  },
  mayUnset: (kind, field) => {
    const { shape } = UNIT_SCHEMAS[kind] as { shape?: Record<string, unknown> }
    const retired: readonly string[] = RETIRED_FIELDS[kind]
    return shape === undefined || Object.hasOwn(shape, field) || retired.includes(field)
  }
})
