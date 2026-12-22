import { RoomRefusal } from '../refusal'
import type { GameStore } from './store'

/**
 * A Game's Safety Protocols (Core Book pp.12-13): the Stop Sign, with its
 * rules.
 *
 * - **The Stop Sign:** any member shows it, with no reason asked, and every
 *   screen asks the table to pause without saying who. Whoever showed it, or
 *   the table runner, lifts it.
 * - **Discord:** each showing posts the bot's fixed words to the Game's bound
 *   channel; there is no opt-in, and unbinding the channel is how it stops. Its
 *   lifting posts too (`events.ts`), so a showing is never left out for coming
 *   soon after another: the last word there would be that play is on while the
 *   table is stopped. The Durable Object posts (`../../worker/tableDiscord.ts`).
 * - **Missed:** a post that did not land is told to whoever showed the sign and
 *   the table runner, who can say it aloud.
 */

export type StopSignRead = {
  /** `missed`: the bound channel did not get it; only its shower and the table runner are told. */
  stop: { shownAt: number; mine: boolean; missed?: true } | null
  mayLift: boolean
}

type StopRow = {
  updatedAt: number
  shownBy: string | null
  shownAt: number | null
  /** When a post of the sign that is up failed to land. */
  missedAt: number | null
}

export class GameSafety {
  constructor(private readonly store: GameStore) {}

  /** The Stop Sign as a member's screen reads it, never saying who showed it; null for a non-member. */
  stopSign(actor: string): StopSignRead | null {
    const member = this.store.member(actor)
    if (member === null) return null
    const runner = this.store.isTableRunner(member)
    const row = this.row()
    const up = row.shownAt !== null
    const mine = up && row.shownBy === actor
    return {
      stop: up
        ? {
            shownAt: Number(row.shownAt),
            mine,
            ...(row.missedAt !== null && (mine || runner) ? { missed: true as const } : {})
          }
        : null,
      mayLift: up && (mine || runner)
    }
  }

  /**
   * Show the Stop Sign: the game is paused for everyone. Showing it while it
   * is up changes nothing. True when it went up: the room then posts it to Discord.
   */
  showStop(actor: string, at: number): boolean {
    return this.store.sql.transaction(() => {
      this.store.requireMember(actor)
      const row = this.row()
      if (row.shownAt !== null) return false
      this.write({
        ...row,
        shownBy: actor,
        shownAt: at,
        missedAt: null,
        updatedAt: at
      })
      return true
    })
  }

  /** Lift the Stop Sign and resume play: whoever showed it, or the table runner. */
  liftStop(actor: string, at: number): void {
    this.store.sql.transaction(() => {
      const member = this.store.requireMember(actor)
      const row = this.row()
      if (row.shownAt === null) return
      if (row.shownBy !== actor && !this.store.isTableRunner(member)) {
        throw new RoomRefusal('Only whoever showed the Stop Sign, or the Mediator, can lift it')
      }
      this.write({ ...row, shownBy: null, shownAt: null, missedAt: null, updatedAt: at })
    })
  }

  /**
   * Whether the post of the sign shown at `shownAt` reached the channel; true
   * when what a member reads changed.
   */
  heardInDiscord(shownAt: number, landed: boolean, at: number): boolean {
    return this.store.sql.transaction(() => {
      const row = this.row()
      if (row.shownAt !== shownAt || landed === (row.missedAt === null)) return false
      this.write({ ...row, missedAt: landed ? null : at, updatedAt: at })
      return true
    })
  }

  /** When the sign that is up was shown; null when none is. */
  shownAt(): number | null {
    return this.row().shownAt
  }

  /** When the Stop Sign last changed; 0 before it was first touched. */
  updatedAt(): number {
    return this.row().updatedAt
  }

  private row(): StopRow {
    const row = this.store.rows('select * from stop_sign where id = 1')[0]
    if (row === undefined) {
      return { updatedAt: 0, shownBy: null, shownAt: null, missedAt: null }
    }
    return {
      updatedAt: Number(row.updated_at),
      shownBy: (row.shown_by as string | null) ?? null,
      shownAt: row.shown_at === null ? null : Number(row.shown_at),
      missedAt: row.missed_at === null ? null : Number(row.missed_at)
    }
  }

  private write(row: StopRow): void {
    this.store.rows(
      `insert into stop_sign (id, shown_by, shown_at, missed_at, updated_at)
       values (1, ?, ?, ?, ?)
       on conflict (id) do update set shown_by = excluded.shown_by, shown_at = excluded.shown_at,
         missed_at = excluded.missed_at, updated_at = excluded.updated_at`,
      row.shownBy,
      row.shownAt,
      row.missedAt,
      row.updatedAt
    )
  }
}
