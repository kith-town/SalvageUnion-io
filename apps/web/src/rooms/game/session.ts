import type { GameStore } from './store'
import { fromJson } from './store'

/**
 * A Game's group session, left running when Play went away (play.md §1):
 * nothing starts one now, and the room ends each once nobody has played for
 * `SESSION_ENDS_IDLE_MS` (`GameRoomLogic.endIdleSession`).
 */

/** The live session as it ends: its start, and its last play (its start or the table's newest line). */
export type PlayedSession = { startedAt: number; lastPlayed: number }

/** How long with no play ends one (r8 B12). Play is the newest line on the table's log, or the start. */
export const SESSION_ENDS_IDLE_MS = 12 * 60 * 60 * 1000

export class GameSession {
  constructor(private readonly store: GameStore) {}

  /** The live session, played so far; null when none is. */
  played(): PlayedSession | null {
    const startedAt = this.startedAt()
    if (startedAt === null) return null
    const newest = this.store.rows('select max(ts) as ts from change_log')[0]?.ts
    return { startedAt, lastPlayed: Math.max(startedAt, newest == null ? 0 : Number(newest)) }
  }

  /**
   * Whether a message to the table opened the session started then, and
   * nothing was played in it: the Mediator told the table something between
   * games. One started by hand counts as play whatever the log holds, as a
   * table can roll its own dice.
   */
  onlyAMessage(startedAt: number): boolean {
    const opener = this.store.rows("select after from change_log where field = 'sessionMessage'")[0]
    if (opener === undefined || fromJson<number>(opener.after) !== startedAt) return false
    const played = this.store.rows(
      `select 1 from change_log
         where ts >= ? and field not in ('alert', 'left', 'returned', 'shelved') and id not like 'discord-missed:%' and not
           (field = 'event' and json_extract(after, '$.kind') in
             ('session', 'join', 'leave', 'role', 'assign', 'stop', 'withdrawn'))
         limit 1`,
      startedAt
    )
    return played.length === 0
  }

  /** The room ends it, when nobody played for `SESSION_ENDS_IDLE_MS` (no member's act). */
  endIdle(): void {
    this.store.rows('delete from session where id = 1')
  }

  private startedAt(): number | null {
    const row = this.store.rows('select started_at from session where id = 1')[0]
    return row === undefined ? null : Number(row.started_at)
  }
}
