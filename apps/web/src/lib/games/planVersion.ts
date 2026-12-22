import type { GamePlan } from 'game-domain/schemas/gamePlan'
import { fnv1a } from '../fnv1a'

/**
 * Which plan this is, by what the Mediator wrote in it: a save says the
 * versions it may replace (`plan.set`'s `was`), and the room refuses it when
 * the plan is some other one. `played` is the room's own mark, kept through
 * any save (`planWith`), so it makes no new version.
 */
export function planVersion(plan: GamePlan): number {
  return fnv1a(
    JSON.stringify([
      plan.notes,
      plan.sessions.map(s => [s.id, s.date ?? null, s.title ?? null, s.note, s.scenes ?? null])
    ])
  )
}
