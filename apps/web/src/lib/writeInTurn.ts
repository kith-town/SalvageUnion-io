/**
 * Whole-field writes that build on each other. The replica is server-first, so
 * until a write is answered the store still shows the field as it was: two
 * quick presses that each replace a list or a set of marks would each start
 * from the old one, and the second would undo the first. Here a press waits
 * for the one before it on the same field, then reads the store and writes, so
 * a refused change is never carried along by the next.
 */

import { subscribeSync, syncStatus } from '../replica/sync'
import { noteWrite } from '../replica/unsaved'
import { inPartnerTurn } from './partnerTurn'

/** The last write out for each key. */
const last = new Map<string, Promise<unknown>>()

/**
 * The turn a pilot's Used marks, injuries and equipment are written in: a
 * Downtime step moves several in one write, so they share it.
 */
export const pilotTurn = (pilotId: string): string => `${pilotId}:pilot`

/** The turn a crawler's Scrap is spent and refunded in, whichever screen does it. */
export const scrapTurn = (crawlerId: string): string => `${crawlerId}:scrapPool`

/** The turn a Mech's loadout and hold are written in: its parts, their conditions and Uses, its lots. */
export const loadoutTurn = (mechId: string): string => `${mechId}:loadout`

/**
 * Run `write` once every earlier write of `key` (`<unit id>:<field>`) has been
 * answered, refused or not; at once when none is out. `write` reads the record
 * itself, when it runs.
 */
export function writeInTurn<T>(key: string, write: () => Promise<T>): Promise<T> {
  const before = last.get(key)
  // One waiting its turn is unsaved already: leaving or signing out waits for it.
  const mine = before === undefined ? start(write) : noteWrite(before.then(write, write))
  last.set(key, mine)
  const done = () => {
    if (last.get(key) === mine) last.delete(key)
  }
  mine.then(done, done)
  return mine
}

/**
 * Run a write that reads and moves several units whole (a change taken back)
 * once every turn of theirs is free. A pilot's turn is taken first, then a
 * Mech's, their companions' and a crawler's, as every other writer nests them,
 * so no two wait on each other.
 */
export function inUnitTurns<T>(
  units: readonly { type: string; id: string }[],
  write: () => Promise<T>
): Promise<T> {
  const idsOf = (...types: string[]) => [
    ...new Set(units.flatMap(unit => (types.includes(unit.type) ? [unit.id] : [])).sort())
  ]
  type Turn = (inner: () => Promise<T>) => Promise<T>
  const turns: Turn[] = [
    ...idsOf('pilot').map(
      (id): Turn =>
        inner =>
          writeInTurn(pilotTurn(id), inner)
    ),
    ...idsOf('mech').map(
      (id): Turn =>
        inner =>
          writeInTurn(loadoutTurn(id), inner)
    ),
    ...idsOf('pilot', 'mech').map(
      (id): Turn =>
        inner =>
          inPartnerTurn(id, inner)
    ),
    ...idsOf('crawler').map(
      (id): Turn =>
        inner =>
          writeInTurn(scrapTurn(id), inner)
    )
  ]
  return turns.reduceRight<() => Promise<T>>((inner, turn) => () => turn(inner), write)()
}

/**
 * As `writeInTurn`, for a write that waits out a dropped connection rather than
 * be refused (`sendStep`): the turn ends when the tab goes offline, so the
 * writes after it go to the outbox instead of standing behind it unsent.
 */
export async function stepInTurn<T>(key: string, write: () => Promise<T>): Promise<T> {
  const { sent } = await writeInTurn(key, async () => {
    const sent = start(write)
    let stop: () => void = () => undefined
    const offline = new Promise<void>(resolve => {
      const heard = () => (syncStatus() === 'offline' ? resolve() : undefined)
      stop = subscribeSync(heard)
      heard()
    })
    const answered = sent.then(
      () => undefined,
      () => undefined
    )
    await Promise.race([answered, offline]).finally(() => stop())
    // Held in a box: a promise returned bare would be waited for.
    return { sent }
  })
  return sent
}

/** `write` begun now, a throw before its first await read as a refusal. */
async function start<T>(write: () => Promise<T>): Promise<T> {
  return write()
}
