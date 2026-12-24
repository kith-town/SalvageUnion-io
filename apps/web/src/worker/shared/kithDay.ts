/**
 * Once a day, how many Campaigns should have their side on Kith.town and don't: a page
 * without its Kith.town section, which nobody reports. An error puts the count in
 * Workers Issues, each day until they are linked. A seat Kith.town refuses is its answer
 * (left, removed, full, ended), and the player's own page says it.
 */

import { reportError } from '../errorReports'
import type { SharedDb } from './db'

const DAY_MS = 24 * 60 * 60 * 1000

/**
 * Only the Campaigns of a Mediator who linked their account a day ago or more
 * (`kith_linked`), when Kith.town has had its hourly tries at their older ones. One made
 * this minute may count for a night: nothing here says when a Game was made. One Kith.town let go (`kith_copies.let_go`), or taken off it, is meant, also by
 * a page that only cleared the link of one Kith.town had made or adopted.
 */
export async function missingOnKith(db: SharedDb, now: number): Promise<number> {
  const row = await db
    .prepare(
      `select count(*) as missing from games g
       where not exists (select 1 from kith_links l where l.game_id = g.game_id)
         and not exists (select 1 from kith_unlinked u where u.game_id = g.game_id)
         and not exists (select 1 from kith_copies c where c.game_id = g.game_id and c.let_go is not null)
         and not exists (select 1 from kith_adoptions a where a.game_id = g.game_id)
         and not exists (select 1 from kith_provisions p
           where p.game_id = g.game_id and p.linked_at is not null)
         and exists (select 1 from memberships m join kith_linked k on k.discord_id = m.discord_id
           where m.game_id = g.game_id and m.mediator = 1 and k.linked_at <= ?1)`
    )
    .bind(now - DAY_MS)
    .first<{ missing: number }>()
  return row?.missing ?? 0
}

/** Counted and said, never in the way of the job it runs beside. */
export async function sayMissing(db: SharedDb, now: number): Promise<void> {
  try {
    const missing = await missingOnKith(db, now)
    if (missing > 0)
      reportError(new Error('Campaigns are missing on Kith.town'), { where: 'cron.kith', missing })
  } catch (error) {
    reportError(error, { where: 'cron.kith' })
  }
}
