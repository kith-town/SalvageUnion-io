/**
 * A Pilot's Critical Injuries in words (Core Book p.241): the kind, then the
 * player's own note, one wording for the sheet, its Log and Play.
 */

import type { Pilot } from 'game-domain/schemas/pilot'
import { libRulesCopy } from '../../messages/lib-rules'

export type Injury = NonNullable<Pilot['injuries']>[number]

/** "Major Injury" or "Minor Injury". */
export const injuryName = (severity: Injury['severity']): string =>
  libRulesCopy(severity === 'major' ? 'majorInjury' : 'minorInjury')

/** One injury: "Major Injury: broken arm", or its kind alone. */
export const injuryLine = (injury: Injury): string =>
  injury.note ? `${injuryName(injury.severity)}: ${injury.note}` : injuryName(injury.severity)

/** Each of a Pilot's injuries, in the order they were taken. */
export const injuryLines = (pilot: Pick<Pilot, 'injuries'>): string[] =>
  (pilot.injuries ?? []).map(injuryLine)

const same = (a: Injury, b: Injury) => a.severity === b.severity && a.note === b.note

/** The list with one injury like `healed` gone, its twins kept. */
export function withoutInjury(injuries: readonly Injury[], healed: Injury): Injury[] {
  const at = injuries.findIndex(each => same(each, healed))
  return injuries.filter((_, i) => i !== at)
}

/** Which of its twins the injury at `index` is: 0 for the first that reads so. */
export function twinOf(injuries: readonly Injury[], index: number): number {
  const self = injuries[index]
  return self === undefined ? 0 : injuries.slice(0, index).filter(each => same(each, self)).length
}

/** How many of them read as `injury` does. */
export const countInjury = (injuries: readonly Injury[], injury: Injury): number =>
  injuries.filter(each => same(each, injury)).length
