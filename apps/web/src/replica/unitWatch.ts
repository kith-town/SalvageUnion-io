/**
 * unitWatch: who hears of the writes `units.ts` makes, for the notices that
 * speak of a change before the server answers it.
 */

import type { OpInput } from 'game-domain/ops/applyOp'
import { fieldSeqOf, headSeqOf } from './replica'
import type { EntityType } from './types'

/** Who hears each write to a unit as it starts: its id. */
const writeWatchers = new Set<(id: string) => void>()

/**
 * Hear every write to a unit as it starts (`update`, `delete`, each half of a `transfer`), by the unit's
 * id: a notice that stands "until the next change to that sheet" leaves on it
 * (`undoToast`). Answers the way to stop hearing.
 */
export function onUnitWrite(watch: (id: string) => void): () => void {
  writeWatchers.add(watch)
  return () => writeWatchers.delete(watch)
}

export function wrote(id: string): void {
  for (const watch of writeWatchers) watch(id)
}

type RefusalWatcher = (id: string, fields: readonly string[]) => void

const refusalWatchers = new Set<RefusalWatcher>()

/**
 * Hear every change to a unit that was not saved, by its id and the fields it
 * would have written: what was said of them ahead of the answer is untrue. A
 * field a later write has taken over is left out, as what stands is about that one.
 */
export function onUnitWriteRefused(watch: RefusalWatcher): () => void {
  refusalWatchers.add(watch)
  return () => refusalWatchers.delete(watch)
}

/** The last write under way to each field, by `<unit id>:<field>`. */
const lastWrite = new Map<string, Promise<unknown>>()

/** How many writes to each unit are under way, by its id. */
const under = new Map<string, number>()

/** How many writes to a unit have not been answered yet, those waiting their turn too. */
export const writesUnder = (id: string): number => under.get(id) ?? 0

const settleWatchers = new Set<(id: string) => void>()

/** Hear each time a unit has no write left under way, saved or refused, by its id. */
export function onUnitWritesSettled(watch: (id: string) => void): () => void {
  settleWatchers.add(watch)
  return () => settleWatchers.delete(watch)
}

/** Once a unit has no write under way: at once where it has none. */
export const writesSettled = (id: string): Promise<void> =>
  new Promise(resolve => {
    if (writesUnder(id) === 0) return resolve()
    const stop = onUnitWritesSettled(settled => {
      if (settled !== id) return
      stop()
      resolve()
    })
  })

/** Tell the refusal watchers if `write`, of these patches, is not saved. Answers `write`. */
export function hearRefusal<R>(
  patches: readonly { id: string; patch: object }[],
  write: Promise<R>
): Promise<R> {
  const written = patches.map(({ id, patch }) => ({ id, fields: Object.keys(patch) }))
  for (const { id, fields } of written)
    for (const field of fields) lastWrite.set(`${id}:${field}`, write)
  /** The fields still this write's, let go of. */
  const settle = () =>
    written.map(({ id, fields }) => ({
      id,
      fields: fields.filter(field => {
        const key = `${id}:${field}`
        return lastWrite.get(key) === write && lastWrite.delete(key)
      })
    }))
  write.then(settle, () => {
    for (const { id, fields } of settle())
      if (fields.length > 0) for (const refused of refusalWatchers) refused(id, fields)
  })
  for (const { id } of patches) under.set(id, writesUnder(id) + 1)
  const landed = () => {
    for (const { id } of patches) {
      const left = writesUnder(id) - 1
      if (left > 0) under.set(id, left)
      else if (under.delete(id)) for (const settled of settleWatchers) settled(id)
    }
  }
  write.then(landed, landed)
  return write
}

/**
 * Whether the room's own copy of the op's unit came down while the op was out.
 * It carries this change and any made meanwhile on another screen, so the copy
 * built before sending is stale: held, the sheet would show old numbers, and
 * the next press would write them over the new ones.
 */
export const arrivedSince = (type: EntityType, op: OpInput): boolean =>
  (headSeqOf(type, op.unitId) ?? null) !== op.baseSeq

/** Whether nobody else has written a field `op` writes since the copy it was made against, as far as the room said. */
export const untouchedSince = (type: EntityType, op: OpInput): boolean =>
  [...Object.keys(op.patch), ...(op.unset ?? [])].every(
    field =>
      field === 'updatedAt' ||
      (fieldSeqOf(type, op.unitId, field) ?? Number.POSITIVE_INFINITY) <= (op.baseSeq ?? 0)
  )
