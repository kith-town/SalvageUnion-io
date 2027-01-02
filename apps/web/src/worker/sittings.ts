/**
 * Telling Kith.town that a Campaign's group has played (kith.md §16): once the
 * room has been quiet for a while, its alarm says when the sitting was and who
 * was in it. Kith.town writes the session down, and asks the Mediator for the
 * recap and the next date.
 */

import { lastPlay, SITTING_GAP_MS, SITTING_KEPT_MS, sittings } from '../rooms/game/sitting'
import type { GameStore } from '../rooms/game/store'
import { reportError } from './errorReports'
import type { KithEnv } from './kithDeps'
import { kithDepsOf } from './kithDeps'
import type { RoomState } from './room'
import { kithOf } from './shared/kithGames'

/** When the last sitting Kith.town was told of ended. */
const TOLD = 'kith-sitting'
/** How long until Kith.town is told again, when it couldn't be. */
const AGAIN_MS = 60 * 60_000
/** How long after a Campaign's copy lands its last sitting is told. */
const SOON_MS = 60_000

type Storage = RoomState['storage']

export class Sittings {
  constructor(
    private readonly room: {
      storage: Storage
      store: () => GameStore
      gameId: () => string
      env: () => Partial<KithEnv>
    }
  ) {}

  /** Somebody played: look again once the table may be done. */
  played(): void {
    this.lookAt(Date.now() + SITTING_GAP_MS)
  }

  /** Kith.town's copy landed: a Campaign linked just now has a sitting it was never told of. */
  async copied(): Promise<void> {
    if ((await this.untold()).length > 0) this.lookAt(Date.now() + SOON_MS)
  }

  /** The room's alarm went off: tell Kith.town of those that are over, and come back for one that isn't. */
  async tell(): Promise<void> {
    const { SHARED, ...env } = this.room.env()
    if (SHARED === undefined) return
    try {
      for (const sitting of await this.untold()) {
        const answer = await kithOf(kithDepsOf({ ...env, SHARED })).played(this.room.gameId(), {
          startsAt: Math.floor(sitting.startedAt / 1000),
          endsAt: Math.floor(sitting.endedAt / 1000),
          who: sitting.who
        })
        if (answer === 'told') await this.room.storage.put(TOLD, sitting.endedAt)
        if (answer === 'away') {
          // Told from this one on, so that a later one doesn't take its place.
          await this.room.storage.put(TOLD, sitting.startedAt - 1)
          this.lookAt(Date.now() + AGAIN_MS)
          break
        }
        // `alone`: not one Kith.town takes, and the next may be.
      }
      const last = lastPlay(this.room.store())
      const over = (last ?? 0) + SITTING_GAP_MS
      if (over > Date.now()) this.lookAt(over)
    } catch (error) {
      reportError(error, { where: 'room.sitting' })
    }
  }

  /** Those since the last Kith.town was told of, oldest first; of a Campaign it never was told of, the newest. */
  private async untold() {
    const now = Date.now()
    const told = await this.room.storage.get<number>(TOLD)
    const over = sittings(this.room.store(), now, told ?? now - SITTING_KEPT_MS)
    return told === undefined ? over.slice(0, 1) : over.reverse()
  }

  /** The room has one alarm: an earlier one comes back to this by itself. */
  private lookAt(at: number): void {
    const set = async () => {
      const due = await this.room.storage.getAlarm()
      if (due === null || due > at) await this.room.storage.setAlarm(at)
    }
    void set().catch(error => reportError(error, { where: 'room.sitting' }))
  }
}
