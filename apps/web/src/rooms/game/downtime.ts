/**
 * A Game's Downtime checklist (docs/architecture/play.md §9): one row while
 * the Mediator has one running, none otherwise. Each player ticks off their
 * own Pilot's steps whenever they like, anyone in the Game the crew's.
 * It changes no sheet, and nothing in it says who is online.
 */

import type { DowntimeRun } from 'game-domain/rules/downtimeList'
import { DOWNTIME_STEPS, withTick } from 'game-domain/rules/downtimeList'
import { RoomRefusal } from '../refusal'
import type { GameStore } from './store'
import { fromJson } from './store'

const NOT_RUNNING = 'Downtime is over'

/** One step to tick or clear: the crew's, or `pilotId`'s. */
export type DowntimeTick = { pilotId?: string | undefined; step: string; done: boolean }

export class GameDowntime {
  constructor(private readonly store: GameStore) {}

  run(): DowntimeRun | null {
    const row = this.store.rows('select body from downtime_list where id = 1')[0]
    return row === undefined ? null : fromJson<DowntimeRun>(row.body)
  }

  /** Whether this began one: pressed twice, the one under way keeps its ticks. */
  start(actor: string, at: number): boolean {
    this.store.requireTableRunner(actor)
    if (this.run() !== null) return false
    this.keep({ startedAt: at, crew: [], pilots: {} })
    return true
  }

  /** Whether there was one to end. */
  end(actor: string): boolean {
    this.store.requireTableRunner(actor)
    if (this.run() === null) return false
    this.store.rows('delete from downtime_list where id = 1')
    return true
  }

  tick(actor: string, { pilotId, step, done }: DowntimeTick): void {
    const member = this.store.requireMember(actor)
    const run = this.run()
    if (run === null) throw new RoomRefusal(NOT_RUNNING)
    const whose = DOWNTIME_STEPS.find(each => each.id === step)?.whose
    if (whose !== (pilotId === undefined ? 'crew' : 'pilot'))
      throw new RoomRefusal('That is not one of these steps')
    if (pilotId !== undefined) {
      const pilot = this.store.requireUnit(pilotId)
      if (pilot.kind !== 'pilot') throw new RoomRefusal('That is not a Pilot')
      if (pilot.ownerId !== actor && !this.store.isTableRunner(member))
        throw new RoomRefusal('Only their player or the Mediator can do that')
    }
    this.keep(withTick(run, pilotId ?? null, step, done))
  }

  private keep(run: DowntimeRun): void {
    this.store.rows(
      `insert into downtime_list (id, body) values (1, ?)
       on conflict(id) do update set body = excluded.body`,
      JSON.stringify(run)
    )
  }
}
