/** Two edits to one unit, both made offline, as the one op that goes up (`outbox.ts`). */

import type { OpInput } from 'game-domain/ops/applyOp'

/** `a` then `b` as one op: `b`'s fields win, its id and its provenance. */
export function foldOps(a: OpInput, b: OpInput): OpInput {
  const patch: Record<string, unknown> = { ...a.patch, ...b.patch }
  const unset = new Set((a.unset ?? []).filter(field => !(field in b.patch)))
  for (const field of b.unset ?? []) {
    unset.add(field)
    delete patch[field]
  }
  const { unset: _was, ...rest } = a
  return {
    ...rest,
    id: b.id,
    at: b.at,
    kind: b.kind,
    source: b.source,
    patch,
    ...(unset.size === 0 ? {} : { unset: [...unset] })
  }
}
