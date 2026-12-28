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
 * (`kith_members`), when Kith.town has had its hourly tries at their older ones. One made
 * this minute may count for a night: nothing here says when a Game was made. One Kith.town let
 * go, or taken off it, is meant.
 */
export async function missingOnKith(db: SharedDb, now: number): Promise<number> {
  const row = await db
    .prepare(
      `select count(*) as missing from games g
       where not exists (select 1 from kith_campaigns k where k.id = g.game_id
           and (coalesce(k.kith_campaign_id, k.taken_off, k.let_go) is not null or k.let_alone = 1))
         and exists (select 1 from memberships m join kith_members k on k.account_id = m.person_id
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

/**
 * What a Worker from before `kith_campaigns` (0035) wrote after that migration ran, as it does
 * until the next one ships and after a rollback: its links and who linked their account, copied
 * across. A row here already stands, so one let go since is never linked again; a link's copy
 * comes with its next change, or the nightly check. Goes with the old tables.
 */
export async function catchUp(db: SharedDb): Promise<void> {
  try {
    await db.batch([
      db.prepare(
        `insert into kith_campaigns (id, kith_campaign_id, linked_at)
         select l.game_id, l.kith_campaign_id, l.linked_at from kith_links l
           join games g on g.game_id = l.game_id
         where true on conflict do nothing`
      ),
      db.prepare(
        `insert into kith_members (account_id, linked_at)
         select k.person_id, k.linked_at from kith_linked k
           join accounts a on a.account_id = k.person_id
         where true on conflict do nothing`
      )
    ])
  } catch (error) {
    reportError(error, { where: 'cron.kith' })
  }
}
