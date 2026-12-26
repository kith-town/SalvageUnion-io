/**
 * What the table's events (`events.ts`) read before an act runs, to say
 * afterwards what it changed: pure reads of the room's store.
 */

import type { GameActName } from './acts'
import type { GameStore } from './store'

/** What an act needs remembered from before it ran, to say what changed. */
export type EventsBefore = {
  stop?: boolean
  /** Who showed the Stop Sign: lifted by anyone else, the Feed names who lifted it (r5 A8). */
  stopBy?: string | null
  /** Who held the unit an assignment moves. */
  holder?: string | null
}

/** What `after` needs from before the act ran. */
export function eventsBefore(store: GameStore, name: GameActName, args: unknown): EventsBefore {
  switch (name) {
    case 'assign':
    case 'unassign':
      return { holder: store.unit(String((args as { unitId: string }).unitId))?.ownerId ?? null }
    case 'safety.showStop':
    case 'safety.liftStop': {
      const row = store.rows(
        'select shown_by from stop_sign where id = 1 and shown_at is not null'
      )[0]
      return {
        stop: row !== undefined,
        stopBy: (row?.shown_by as string | null | undefined) ?? null
      }
    }
    default:
      return {}
  }
}
