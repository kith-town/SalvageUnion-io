/**
 * Who the Mediator of a Game that isn't on Kith.town marked "Out today"
 * (docs/architecture/games.md §4). A mark lapses by itself. A linked Game's
 * absences are Kith.town's own answers, so the Worker reads and writes none
 * here for one (`worker/shared/absences.ts`).
 */

import { RoomRefusal } from '../refusal'
import type { GameStore } from './store'

/** How long a mark stands: a day's play, and never the next day's. */
export const OUT_FOR_MS = 12 * 60 * 60_000

export type AbsenceMark = { userId: string; out: boolean }

export class GameAbsences {
  constructor(private readonly store: GameStore) {}

  /** Who is marked out now, for the Mediator alone. */
  out(actor: string, at: number): string[] {
    this.store.requireTableRunner(actor)
    return this.store
      .rows(
        `select user_id from absences
         where at > ? and user_id in (select user_id from members) order by user_id`,
        at - OUT_FOR_MS
      )
      .map(row => String(row.user_id))
  }

  /** Mark a player out from `at`, or take the mark off. */
  mark(actor: string, { userId, out }: AbsenceMark, at: number): void {
    this.store.requireTableRunner(actor)
    if (userId === actor || this.store.member(userId) === null)
      throw new RoomRefusal('That is not a player in this Campaign')
    this.forget(userId)
    this.store.rows('delete from absences where at <= ?', at - OUT_FOR_MS)
    if (out) this.store.rows('insert into absences (user_id, at) values (?, ?)', userId, at)
  }

  forget(userId: string): void {
    this.store.rows('delete from absences where user_id = ?', userId)
  }
}
