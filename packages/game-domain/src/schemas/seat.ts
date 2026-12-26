import type { CoreRollBand } from 'salvageunion-reference/rules'

/**
 * The vocabulary of a pilot's seat, whose rows the rooms keep (`rooms/seats.ts`).
 *
 * A seat is a pilot's play state, in a Game (shared with the crew and saved on
 * the Game, [ADR-038](../../../../docs/architecture/table.md) §2)
 * or solo, on its owner's shelf. Play wrote them; the rooms still carry the
 * rows they have with their pilot (docs/architecture/play.md §1).
 *
 * One seat per pilot, not per member: a member covering for an absent player
 * runs two. A seat points at its pilot and boarded mech by app id, the way
 * soft-link ends do, and is never a field on either record. That keeps mount
 * state out of sheets and public sheets.
 */

/** Self-declared engagement range band. */
export type RangeBand = 'Close' | 'Medium' | 'Long' | 'Far'

/** On foot, or boarded in one mech (by app id). */
export type SeatMount = { kind: 'foot' } | { kind: 'boarded'; mechId: string }

/**
 * The deck action that was in progress: which one, and how far the player had
 * got. A row's own value, read back as it was written.
 */
export type SeatResolving = {
  ref: string
  name: string
  activated: boolean
  /**
   * The die, and the Core Mechanic band it falls in. An action with a table of
   * its own (an Escape Hatch) names it: the die is read there, and the band is
   * not what happened.
   */
  roll?: { roll: number; band: CoreRollBand; table?: string }
  /** An Area Salvage's roll, with the Tech Level of the area its Supply was spent on. */
  salvage?: { roll: number; areaTl: number }
  /** Who paid an Area Salvage's cost. */
  paidBy?: 'pilot' | 'mech'
  applied: boolean
}
