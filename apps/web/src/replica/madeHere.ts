/** The changes this tab made, by op id: what its sheets' Ctrl+Z and floating Undo may take back (r5 C2). */

import type { OpInput } from 'game-domain/ops/applyOp'
import { SHEET_AUTO } from './provenance'

const madeHere = new Set<string>()

type MadeOp = Pick<OpInput, 'id' | 'unitId' | 'source'>

const madeWatchers = new Set<(op: MadeOp) => void>()

/** Hear each change this tab makes, as its op is built. Answers the way to stop hearing. */
export function onMade(watch: (op: MadeOp) => void): () => void {
  madeWatchers.add(watch)
  return () => madeWatchers.delete(watch)
}

const unmadeWatchers = new Set<(op: string) => void>()

/** Hear each op of this tab's that was not saved, by its id. */
export function onUnmade(watch: (op: string) => void): () => void {
  unmadeWatchers.add(watch)
  return () => unmadeWatchers.delete(watch)
}

/** Tell that `ops` were not saved if `sent` fails. Answers `sent`. */
export function unmadeUnless<T>(ops: readonly { id: string }[], sent: Promise<T>): Promise<T> {
  sent.catch(() => {
    for (const { id } of ops) for (const watch of unmadeWatchers) watch(id)
  })
  return sent
}

/** The op each one made offline went up in, by its id: the later of two to a unit (`outbox.ts`). */
const foldedInto = new Map<string, string>()

/** Note that an op waiting to go up is now part of `into`. */
export const noteFold = (op: string, into: string): void => void foldedInto.set(op, into)

/** The op a change is in the Change Log by. */
export const loggedAs = (op: string): string => {
  const into = foldedInto.get(op)
  return into === undefined ? op : loggedAs(into)
}

/** Whether the op took others in with it. */
export const tookOthersIn = (op: string): boolean => [...foldedInto.values()].includes(op)

type BackWatcher = (opIds: readonly string[], back: boolean) => void

const backWatchers = new Set<BackWatcher>()

/** Hear each change a sheet's Undo has taken back (`back`), or its Redo made again, once that has landed, by its ops. */
export function onStoodBack(watch: BackWatcher): () => void {
  backWatchers.add(watch)
  return () => backWatchers.delete(watch)
}

export const stoodBack: BackWatcher = (opIds, back) => {
  for (const watch of backWatchers) watch(opIds, back)
}

/** Note an op as this tab's, but for one the app made by itself (`SHEET_AUTO`). */
export function noteMade(op: MadeOp): void {
  if (op.source !== SHEET_AUTO.source) madeHere.add(op.id)
  for (const watch of madeWatchers) watch(op)
}

/** Whether this tab made the op (a Change Log change's id). */
export const madeInThisTab = (opId: string): boolean => madeHere.has(opId)

/** Whether this tab has made any change at all. */
export const madeAnyInThisTab = (): boolean => madeHere.size > 0
