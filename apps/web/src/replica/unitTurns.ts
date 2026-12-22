/**
 * The writes out for each unit, in the order they were made: each waits for
 * the one before it to the same unit.
 */

import { noteWrite } from './unsaved'

/** Each unit's last write, settled or not: the next one to it waits behind this. */
const writing = new Map<string, Promise<unknown>>()

/**
 * Run `write` once every earlier write to the units in `ids` has settled, so
 * it reads the copy they left and makes its op against the head they moved
 * (ADR-063): two quick presses of one stepper are two ops in order, never the
 * second refused as a conflict with the player's own first. A write that
 * failed holds nobody up.
 */
export function inTurn<R>(ids: readonly string[], write: () => Promise<R>): Promise<R> {
  const earlier = ids.flatMap(id => writing.get(id) ?? [])
  if (earlier.length === 0) return track(ids, write())
  return track(
    ids,
    Promise.allSettled(earlier).then(() => write())
  )
}

function track<R>(ids: readonly string[], write: Promise<R>): Promise<R> {
  // Unsaved until the room answers: leaving asks first, the sheet's sign reads it.
  const run = noteWrite(write)
  const settled = run.catch(() => undefined)
  for (const id of ids) writing.set(id, settled)
  void settled.then(() => {
    for (const id of ids) if (writing.get(id) === settled) writing.delete(id)
  })
  return run
}

/**
 * Once no write to any of `ids` is out, whichever screen made it: for one that
 * reads a whole list and writes it back. Null where none is.
 */
export function unitsSettled(ids: readonly string[]): Promise<void> | null {
  const out = ids.flatMap(id => writing.get(id) ?? [])
  if (out.length === 0) return null
  return Promise.all(out).then(() => unitsSettled(ids) ?? undefined)
}
