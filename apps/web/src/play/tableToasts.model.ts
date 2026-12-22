/** Which of the table's events a screen says as a toast (`useTableToasts`), pure. */

import { truncate } from 'salvageunion-reference'
import { proseWords } from '../lib/proseWords'
import type { TableEvent } from '../rooms/game/events'
import type { Heard } from './tableNotices.model'

/**
 * Another member's change to one of the viewer's own units, newly heard: the
 * one table event their screen toasts (r6 A3), since it is done to what is
 * theirs. The newest, or null.
 */
export function doneToMine(
  events: readonly TableEvent[],
  heard: Heard | null,
  viewerId: string | null,
  mine: ReadonlySet<string>
): TableEvent | null {
  if (heard === null) return null
  const done = events.filter(
    event =>
      event.kind === 'vitals' &&
      event.actorId !== null &&
      event.actorId !== viewerId &&
      event.vital?.unitId !== undefined &&
      mine.has(event.vital.unitId) &&
      heard.get(event._id) !== event.text
  )
  return done.sort((a, b) => a.ts - b.ts).at(-1) ?? null
}

/**
 * Another member's roll, newly heard: the newest, or null. A player's Play
 * screen says it as a line that fades, since their Feed is a tab away on a
 * phone and below the fold elsewhere.
 */
export function crewRoll(
  events: readonly TableEvent[],
  heard: Heard | null,
  viewerId: string | null
): TableEvent | null {
  if (heard === null) return null
  const rolls = events.filter(
    event =>
      event.kind === 'roll' &&
      event.actorId !== viewerId &&
      event.private !== true &&
      event.veiled !== true &&
      heard.get(event._id) !== event.text
  )
  return rolls.sort((a, b) => a.ts - b.ts).at(-1) ?? null
}

/** The most a roll's line holds. */
const ROLL_LINE = 80

/** A roll as its line: who, on what, and how it landed; what that means is the Feed's to say. */
export function rollLine(event: TableEvent): string {
  const words = proseWords(event.text)
  return truncate(/^(.* · \d+ · [^:·]+): /.exec(words)?.[1] ?? words, ROLL_LINE)
}

/** Everything heard once `events` are: a line that scrolled off the stream stays heard. */
export function nowHeard(events: readonly TableEvent[], heard: Heard | null): Heard {
  return new Map([...(heard ?? []), ...events.map(event => [event._id, event.text] as const)])
}
