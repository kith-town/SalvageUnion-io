import type { SharedDb } from './db'

/**
 * A Game's name where its Discord channel is another Game's too, for the posts there to say whose
 * they are; undefined where it has the channel to itself. A leaf: the Game room's bundle loads it.
 */
export async function nameWhereShared(
  db: SharedDb,
  gameId: string,
  channelId: string
): Promise<string | undefined> {
  const row = await db
    .prepare(
      `select name from games where game_id = ?1 and exists (select 1 from channel_bindings
       where channel_id = ?2 and game_id is not null and game_id <> ?1)`
    )
    .bind(gameId, channelId)
    .first<{ name: string }>()
  return row?.name
}
