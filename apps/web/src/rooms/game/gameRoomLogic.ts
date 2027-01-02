import type { ApplyOp } from '../ops'
import type { RoomSql } from '../sql'
import { GameAbsences } from './absences'
import { GameDowntime } from './downtime'
import type { GameEvents, TableEvent } from './events'
import { GmEditEvents } from './gmEditEvents'
import { GameLog } from './log'
import { GamePlanStore } from './plan'
import { GameRoster, randomInviteCode } from './roster'
import { GameSafety } from './safety'
import { GameSession, SESSION_ENDS_IDLE_MS } from './session'
import { GameStore } from './store'
import { GameTransit } from './transit'
import { GameUnits } from './units'

/**
 * One Game's room, as plain logic over its SQL: what the `GameRoom`
 * Durable Object serves (`../../worker/rooms.ts`).
 */
export class GameRoomLogic {
  readonly store: GameStore
  readonly roster: GameRoster
  readonly units: GameUnits
  readonly transit: GameTransit
  readonly safety: GameSafety
  readonly session: GameSession
  readonly plan: GamePlanStore
  readonly downtime: GameDowntime
  readonly absences: GameAbsences
  readonly log: GameLog
  readonly events: GameEvents
  /** Mints an id for what the room makes (a Stop Sign's press). */
  readonly newId: () => string

  constructor(
    sql: RoomSql,
    deps: { applyOp: ApplyOp; newId?: () => string; mintCode?: () => string }
  ) {
    const store = new GameStore(sql)
    this.store = store
    const newId = deps.newId ?? (() => crypto.randomUUID())
    this.newId = newId
    this.units = new GameUnits(store, deps.applyOp, newId)
    this.plan = new GamePlanStore(store)
    this.roster = new GameRoster(store, this.units, deps.mintCode ?? randomInviteCode, from =>
      this.plan.sessionDays(from)
    )
    this.transit = new GameTransit(store, this.units)
    this.safety = new GameSafety(store)
    this.session = new GameSession(store)
    this.downtime = new GameDowntime(store)
    this.absences = new GameAbsences(store)
    this.log = new GameLog(store, newId)
    this.events = new GmEditEvents(store, newId)
  }

  /**
   * Forget a member (they left, or deleted their account). When they were the
   * last Mediator, whoever takes the table gets it as the `setMediator` act
   * hands it: notes kept before they had authors settle on the one leaving
   * first, so the next GM never reads them, and the encounter left running
   * loses its private ones.
   */
  forget(userId: string, at: number): { empty: boolean; promoted?: string } {
    if (this.store.member(userId)?.mediator === true) this.plan.settle(at)
    this.safety.forget(userId)
    this.absences.forget(userId)
    const forgot = this.roster.forgetMember(userId)
    if (forgot.promoted !== undefined) this.dropRunNotes()
    return forgot
  }

  /**
   * A new Mediator never gets the last one's private notes (r6 B1): those of
   * the encounter left running when Play went away go when the table changes hands.
   */
  dropRunNotes(): void {
    this.store.rows("update running_encounter set body = json_set(body, '$.notes', '')")
  }

  /**
   * A group session left running when Play went away ends once nobody has
   * played for `SESSION_ENDS_IDLE_MS` (r8 B12): at the moment it ran out, with
   * the plan it played marked, and a line for the table, which this answers.
   * The room calls it before each act. Nothing starts one now.
   */
  endIdleSession(at: number): TableEvent[] {
    const played = this.session.played()
    if (played === null) return []
    const ended = played.lastPlayed + SESSION_ENDS_IDLE_MS
    if (at < ended) return []
    // A message to the table between games starts a session too, and plays no plan. Asked before
    // the room tidies up, which writes lines of its own.
    const onlyAMessage = this.session.onlyAMessage(played.startedAt)
    this.store.sql.transaction(() => {
      this.session.endIdle()
      if (!onlyAMessage) {
        const day = new Date(played.lastPlayed).toISOString().slice(0, 10)
        this.plan.markPlayed(day, played, played.lastPlayed, ended)
      }
    })
    return [this.events.endedIdle(ended)]
  }
}
