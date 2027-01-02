import type { GameStore } from './store'

/**
 * The table's Change Log: feed rows on the Game that change no unit (ADR-063
 * §7). A member's rolls, from a sheet or the bot's `/su roll`; a unit's change is
 * its op, so its history is `units.history`. `events.ts` reads the rows back,
 * and `rolls.ts` the rolls alone.
 *
 * Rows from Play keep who may read them. A roll logged `private` (ADR-051
 * §9a) is served to a Mediator only, and one logged `veiled` (§9b) to a player
 * as its veiled line, unless a Mediator had revealed it.
 */

/** A row the Worker appends, as `changeLog.appendChangeLog` takes it. */
export type LogEntry = {
  entityType: string
  field: string
  after?: unknown
  source: string
  ts: number
}

/** A roll's row as its `after` keeps it. */
export type StoredRoll = {
  description?: unknown
  private?: unknown
  /** The line a player reads in its place. */
  veiled?: unknown
  revealed?: unknown
  /** What was rolled, the dice and where they landed: on rows a sheet wrote. */
  what?: unknown
  rolls?: unknown
  result?: unknown
  /** Whose character it was rolled for, and whether the Mediator rolled it for them. */
  character?: unknown
  byGm?: unknown
}

/**
 * A roll's line as one reader is served it (ADR-051 §9b): a veiled roll reads
 * whole to a Mediator, marked, and as its veiled line to anyone else, until it
 * is revealed.
 */
export function rollLineFor(
  after: unknown,
  mediates: boolean
): { description: string; veiled?: true } {
  const roll = after as StoredRoll | null
  const whole = typeof roll?.description === 'string' ? roll.description : 'A roll'
  if (typeof roll?.veiled !== 'string' || roll.revealed === true) return { description: whole }
  return mediates ? { description: whole, veiled: true } : { description: roll.veiled }
}

/** Whether a roll's row is still kept from the players whole: private, and never revealed (r3 A1). */
export function isPrivateRoll(after: unknown): boolean {
  const roll = after as StoredRoll | null
  return roll?.private === true && roll.revealed !== true
}

/** Whether a Mediator showed the table this roll (`reveal`). */
export function isRevealedRoll(after: unknown): boolean {
  return (after as StoredRoll | null)?.revealed === true
}

export class GameLog {
  constructor(
    private readonly store: GameStore,
    private readonly newId: () => string
  ) {}

  /** A member's rows about the table (their rolls); a row about a unit is its op, and not kept. */
  append(actor: string, entries: readonly LogEntry[]): void {
    this.store.sql.transaction(() => {
      this.store.requireMember(actor)
      for (const e of entries) {
        if (e.entityType !== 'game') continue
        this.store.rows(
          'insert into change_log (id, field, after, source, actor_id, ts) values (?, ?, ?, ?, ?, ?)',
          this.newId(),
          e.field,
          JSON.stringify(e.after ?? null),
          e.source,
          actor,
          e.ts
        )
      }
    })
  }
}
