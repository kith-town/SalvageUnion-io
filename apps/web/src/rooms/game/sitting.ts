/**
 * A sitting: a stretch of play the room can see without anybody saying the
 * group is playing (kith.md §16). Read off the room's rolls and the changes to
 * its sheets; what was rolled or changed stays here, only who and when is told.
 */

import type { GameStore } from './store'

/** Nothing for this long ends a sitting. */
export const SITTING_GAP_MS = 90 * 60_000
/** Shorter than this, people were only looking in on their sheets. */
const SHORTEST_MS = 30 * 60_000
/** Kith.town takes none that ended longer ago. */
export const SITTING_KEPT_MS = 14 * 24 * 60 * 60_000
/** How many people, each with so many lines, make it the group and not one player at their own sheet. */
const PLAYERS = 2
const LINES_EACH = 2

export type Sitting = { startedAt: number; endedAt: number; who: string[] }

type Line = { ts: number; who: string }

/** When somebody last played here, or null. */
export const lastPlay = (store: GameStore): number | null => playLines(store, 0, 1)[0]?.ts ?? null

/** Play's own lines since `since`, newest first. */
function playLines(store: GameStore, since: number, most: number): Line[] {
  return store
    .rows(
      `select ts, actor_id from change_log
       where actor_id is not null and ts > ?
         and (field = 'roll' or (field = 'event' and json_extract(after, '$.kind') = 'vitals'))
       order by ts desc limit ?`,
      since,
      most
    )
    .map(row => ({ ts: Number(row.ts), who: String(row.actor_id) }))
}

/** The sittings over by `now` that ended after `since`, newest first. */
export function sittings(store: GameStore, now: number, since: number): Sitting[] {
  const after = Math.max(since, now - SITTING_KEPT_MS)
  const found: Sitting[] = []
  let lines: Line[] = []
  const close = () => {
    const sitting = sittingOf(lines, now)
    if (sitting !== null) found.push(sitting)
    lines = []
  }
  for (const line of playLines(store, after, -1)) {
    const next = lines.at(-1)
    if (next !== undefined && next.ts - line.ts > SITTING_GAP_MS) close()
    lines.push(line)
  }
  close()
  return found
}

/** Those lines, newest first, as a sitting: null while it may go on, or where it was none. */
function sittingOf(lines: readonly Line[], now: number): Sitting | null {
  const endedAt = lines[0]?.ts
  const startedAt = lines.at(-1)?.ts
  if (endedAt === undefined || startedAt === undefined) return null
  if (now - endedAt < SITTING_GAP_MS || endedAt - startedAt < SHORTEST_MS) return null
  const count = new Map<string, number>()
  for (const { who } of lines) count.set(who, (count.get(who) ?? 0) + 1)
  const played = [...count.values()].filter(n => n >= LINES_EACH).length
  return played < PLAYERS ? null : { startedAt, endedAt, who: [...count.keys()] }
}
