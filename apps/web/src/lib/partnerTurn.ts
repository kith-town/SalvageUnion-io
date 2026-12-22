/**
 * One write of a host's companions at a time: they are one list on the
 * pilot's or mech's record, so each write is made from the list the one
 * before it left, never from a copy read before that landed.
 */

import { noteWrite } from '../replica/unsaved'

/** The last companion write out for each host, by the host's id. */
const lastWrite = new Map<string, Promise<unknown>>()

/** Make `write` once every earlier companion write to `hostId` has settled. */
export function inPartnerTurn<T>(hostId: string, write: () => Promise<T>): Promise<T> {
  const earlier = lastWrite.get(hostId)
  // One waiting its turn is unsaved already: leaving or signing out waits for it.
  const run = earlier === undefined ? write() : noteWrite(earlier.then(write, write))
  lastWrite.set(hostId, run)
  const done = () => {
    if (lastWrite.get(hostId) === run) lastWrite.delete(hostId)
  }
  run.then(done, done)
  return run
}
