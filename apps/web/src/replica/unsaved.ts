/**
 * What this tab has not yet kept: the writes on their way to a room, and the
 * outbox's ops while the device holds no copy of them (a private window, a
 * storage refusal). While any is, leaving the page asks first (`guardLeaving`);
 * once all are kept, it leaves freely, and no `beforeunload` listener stands
 * (one that stood always would cost the page its back-forward cache).
 *
 * A sheet's quiet answer reads the latest write here (`useLatestWrite`).
 */

import { useSyncExternalStore } from 'react'

/** A unit's last write: on its way, landed, or refused. */
export type WriteState = 'saving' | 'saved' | 'failed'

/** The tab's latest write, and which one it is. */
let latest: WriteState | null = null
let serial = 0
let inFlight = 0
let outboxUnkept = false
/** Which signing in the writes belong to: `forgetUnsaved` starts another. */
let turn = 0
const listeners = new Set<() => void>()

function changed(): void {
  for (const listener of [...listeners]) listener()
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** Hold `run`, a write to a unit, as unsaved until it settles; answers it. */
export function noteWrite<R>(run: Promise<R>): Promise<R> {
  inFlight += 1
  serial += 1
  const mine = serial
  const from = turn
  latest = 'saving'
  changed()
  const settle = (state: WriteState) => {
    if (from !== turn) return
    inFlight -= 1
    // A later write speaks for the tab now.
    if (mine === serial) latest = state
    changed()
  }
  run.then(
    () => settle('saved'),
    () => settle('failed')
  )
  return run
}

/** Whether the outbox holds ops the device has not kept (`keepOutbox` answered false). */
export function holdOutboxUnkept(unkept: boolean): void {
  if (unkept === outboxUnkept) return
  outboxUnkept = unkept
  changed()
}

/**
 * Signed out, and this browser's copy gone: nobody is left to save anything for,
 * so nothing asks before the page is left. A write still out settles unheard.
 */
export function forgetUnsaved(): void {
  turn += 1
  latest = null
  inFlight = 0
  outboxUnkept = false
  changed()
}

/** Whether anything written here is not yet kept, by a room or on the device. */
export function hasUnsaved(): boolean {
  return inFlight > 0 || outboxUnkept
}

/** Whether a write is on its way to a room. */
export function writesInFlight(): boolean {
  return inFlight > 0
}

/** Hear, once, when no write is on its way any more, landed or refused. Answers the way to stop hearing. */
export function onWritesSettled(heard: () => void): () => void {
  const stop = subscribe(() => {
    if (inFlight > 0) return
    stop()
    heard()
  })
  return stop
}

/** Resolves once no write is on its way, landed or refused. */
export function writesSettled(): Promise<void> {
  return inFlight === 0 ? Promise.resolve() : new Promise(resolve => onWritesSettled(resolve))
}

/** The tab's latest write to a unit, null before any: on a sheet, the sheet's own. */
export function useLatestWrite(): WriteState | null {
  return useSyncExternalStore(
    subscribe,
    () => latest,
    () => null
  )
}

/**
 * Ask before the page is left while anything is unsaved (`hasUnsaved`): the
 * browser's own question, its words its own. Answers the teardown.
 */
export function guardLeaving(
  target: Pick<Window, 'addEventListener' | 'removeEventListener'> = window
): () => void {
  const ask = (event: BeforeUnloadEvent) => {
    event.preventDefault()
    // Older engines ask only when a value is set.
    event.returnValue = ''
  }
  let standing = false
  const follow = () => {
    const should = hasUnsaved()
    if (should === standing) return
    standing = should
    if (should) target.addEventListener('beforeunload', ask)
    else target.removeEventListener('beforeunload', ask)
  }
  const stop = subscribe(follow)
  follow()
  return () => {
    stop()
    if (standing) target.removeEventListener('beforeunload', ask)
  }
}

/**
 * A unit test's reset.
 * @testOnly
 */
export function resetUnsaved(): void {
  serial = 0
  forgetUnsaved()
}
