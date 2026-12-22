/**
 * A Game's plan (ADR-067 §4): its Mediator's notes and sessions, one row.
 * The table runner's alone (the Mediator): nobody else reads or writes it, and it rides no socket.
 *
 * Its notes are their author's: a runner reads and writes only their own, so
 * handing the table over hands over the sessions and never a note. Whoever
 * wrote some can still read them back once the table is someone else's
 * (`readOwn`), and only them. Notes kept
 * before they had authors belong to whoever ran the table then (`settle`).
 */

import { runsTable } from 'game-domain/games/roles'
import type { GamePlan, OwnPlanNotes, StoredGamePlan } from 'game-domain/schemas/gamePlan'
import {
  EMPTY_GAME_PLAN,
  GamePlanSchema,
  markPlayed,
  ownNotesFor,
  planFor,
  planWith,
  StoredGamePlanSchema,
  sessionDaysFrom
} from 'game-domain/schemas/gamePlan'
import { planVersion } from '../../lib/games/planVersion'
import type { GameStore } from './store'
import { fromJson } from './store'

/**
 * How many saves the room remembers having kept: a device closed on one may
 * send it again only after a long evening's prep on another.
 */
const LANDED_KEPT = 1000

export class GamePlanStore {
  constructor(private readonly store: GameStore) {}

  /** The actor's plan: the Game's sessions and their own notes; empty where none was written. */
  read(actor: string): GamePlan {
    this.store.requireTableRunner(actor)
    return planFor(this.stored(), actor)
  }

  /**
   * The notes a member wrote while they ran the table, to read once they no
   * longer do (MD4-17): their own and nobody else's, or null with none.
   */
  readOwn(actor: string): OwnPlanNotes | null {
    this.store.requireMember(actor)
    return ownNotesFor(this.stored(), actor)
  }

  /**
   * Keep what the actor wrote: the sessions for the Game, the notes as theirs
   * alone. `was` is the versions it may replace (`planVersion`). When the plan
   * is another by now, written on another screen, nothing is kept and that plan
   * is the answer; null says it was kept. A page from before `was` sends none.
   * `saveId` names the save: one sent again, by a device that never heard it
   * was kept, is kept already, and what replaced it since stays.
   */
  write(
    actor: string,
    plan: unknown,
    at: number,
    { was, saveId }: { was?: readonly number[] | undefined; saveId?: string | undefined } = {}
  ): GamePlan | null {
    return this.store.sql.transaction(() => {
      this.store.requireTableRunner(actor)
      const next = GamePlanSchema.parse(plan)
      const stored = this.stored()
      const current = planFor(stored, actor)
      const version = planVersion(current)
      if (saveId !== undefined && this.landed().includes(saveId)) return null
      if (was !== undefined && !was.includes(version) && version !== planVersion(next)) {
        return current
      }
      this.keep(planWith(stored, actor, next), at)
      if (saveId !== undefined) this.noteLanded(actor, saveId)
      return null
    })
  }

  /**
   * Before the table changes hands: notes kept before they had authors are
   * marked as whoever runs the table now, so the next runner never reads them.
   */
  settle(at: number): void {
    const stored = this.stored()
    if (
      stored.author !== undefined ||
      this.store.rows('select 1 from plan where id = 1').length === 0
    )
      return
    const members = this.store.members()
    const runner = members.find(runsTable)
    if (runner !== undefined) this.keep({ ...stored, author: runner.userId }, at)
  }

  /**
   * The group session ended on `day` (r8 B8): the plan the table played is
   * marked played (`markPlayed`), so the next plan is the next session.
   */
  markPlayed(day: string, at: number): void {
    const marked = markPlayed(this.stored(), day)
    if (marked !== null) this.keep(marked, at)
  }

  /** The session days from `from` on, for any member: the days and nothing else. */
  sessionDays(from: string): string[] {
    return sessionDaysFrom(this.stored(), from)
  }

  /** The saves last kept, newest first. */
  private landed(): string[] {
    const row = this.store.rows("select after from change_log where field = 'planKept'")[0]
    return row === undefined ? [] : fromJson<string[]>(row.after)
  }

  /** One `change_log` row, replaced each time; at 0, as it is no sign that the table is playing. */
  private noteLanded(actor: string, saveId: string): void {
    const landed = [saveId, ...this.landed()].slice(0, LANDED_KEPT)
    this.store.rows(
      `insert or replace into change_log (id, field, after, source, actor_id, ts)
         values ('plan-kept', 'planKept', ?, 'plan', ?, 0)`,
      JSON.stringify(landed),
      actor
    )
  }

  private stored(): StoredGamePlan {
    const row = this.store.rows('select body from plan where id = 1')[0]
    if (row === undefined) return EMPTY_GAME_PLAN
    const parsed = StoredGamePlanSchema.safeParse(fromJson<unknown>(row.body))
    return parsed.success ? parsed.data : EMPTY_GAME_PLAN
  }

  private keep(plan: StoredGamePlan, at: number): void {
    this.store.rows(
      `insert into plan (id, body, updated_at) values (1, ?, ?)
       on conflict(id) do update set body = excluded.body, updated_at = excluded.updated_at`,
      JSON.stringify(plan),
      at
    )
  }
}
