import type { Stored } from './eventLines'
import type { GameRoomLogic } from './gameRoomLogic'

/** How often the Mediator is told that the channel does not get the table's events. */
const TOLD_EVERY_MS = 60 * 60_000

/**
 * The bound channel did not get what the table posted: a private line on the
 * Mediator's Feed. One about the table's events comes at most once an hour,
 * since the next most likely fails as well; the Stop Sign's and an alert's
 * (`always`) are each told. True when it wrote one.
 */
export function noteDiscordMissed(
  room: Pick<GameRoomLogic, 'store' | 'newId'>,
  why: string,
  at: number,
  always: boolean
): boolean {
  const told = always
    ? []
    : room.store.rows(
        "select 1 from change_log where id like 'discord-missed:%' and ts > ? limit 1",
        at - TOLD_EVERY_MS
      )
  if (told.length > 0) return false
  const line: Stored = {
    kind: 'action',
    text: `Discord did not get what the table posted: ${why}`,
    private: true
  }
  room.store.rows(
    'insert into change_log (id, field, after, source, actor_id, ts) values (?, ?, ?, ?, ?, ?)',
    `discord-missed:${room.newId()}`,
    'event',
    JSON.stringify(line),
    'table',
    null,
    at
  )
  return true
}
