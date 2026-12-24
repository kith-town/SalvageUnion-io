/**
 * A Game and its linked Kith table (ADR-070, kith.md §8): which Game a table is, who its
 * Mediator took off it, and who Kith can name. Who sits at it is Kith.town's copy's to say
 * (`./kithCopy.ts`).
 */

import type { SharedDb } from './db'

/**
 * The Mediator removed someone here (`removed`), or they came back: the table is told of a
 * removal as Kith's copy takes them off, and Kith seats nobody taken off (`KithSite.seat`).
 * Kept by the name Kith knows them by (`discordId`), which outlives their account here.
 * Best effort, after the act it follows: a miss never undoes the removal or the join.
 */
export async function noteKithRemoval(
  db: SharedDb,
  gameId: string,
  discordId: string | Promise<string>,
  removed: boolean
): Promise<void> {
  try {
    const who = await discordId
    const write = removed
      ? db
          .prepare(
            `insert into kith_seat_removals (game_id, discord_id, removed_at) values (?1, ?2, ?3)
           on conflict (game_id, discord_id) do update set removed_at = excluded.removed_at`
          )
          .bind(gameId, who, Date.now())
      : db
          .prepare('delete from kith_seat_removals where game_id = ?1 and discord_id = ?2')
          .bind(gameId, who)
    await write.run()
  } catch (error) {
    console.warn(`[kith] seat removal for ${gameId} not ${removed ? 'noted' : 'cleared'}`, error)
  }
}

/**
 * The Game linked to a Kith table, and its Mediator, as the rooms name them. More than one Game here
 * may link one table (a link is per Game): then which is the table's is
 * unknown, and `'ambiguous'` says so.
 */
export async function gameFor(
  db: SharedDb,
  kithCampaignId: string
): Promise<{ gameId: string; mediator: string | null } | null | 'ambiguous'> {
  const { results } = await db
    .prepare(
      `select k.game_id, m.discord_id, (exists (select 1 from kith_provisions p
         where p.kith_campaign_id = ?1 and p.game_id = k.game_id
           and p.discord_id = m.discord_id)
         or exists (select 1 from kith_adoptions a
         where a.kith_campaign_id = ?1 and a.game_id = k.game_id
           and a.discord_id = m.discord_id)) as provisioned
       from kith_links k
       join games g on g.game_id = k.game_id
       left join memberships m on m.game_id = k.game_id and m.mediator = 1
       where k.kith_campaign_id = ?1 order by k.linked_at, k.game_id`
    )
    .bind(kithCampaignId)
    .all<{ game_id: string; discord_id: string | null; provisioned: number }>()
  const games = new Set(results.map(r => r.game_id))
  // Several linked: the one Kith made (or adopted) here for the table now (a Game made again after its
  // Mediator left the first leaves that one linked for those still in it).
  const named = results.filter(r => r.provisioned === 1)
  const pick =
    games.size === 1 ? results : new Set(named.map(r => r.game_id)).size === 1 ? named : null
  const [first] = pick ?? []
  if (games.size === 0) return null
  if (first === undefined) return 'ambiguous'
  return { gameId: first.game_id, mediator: first.discord_id }
}

/** A Game they mediate that they linked to the Kith table themselves: the one Kith adopted for it, else first linked. */
export async function handLinked(
  db: SharedDb,
  person: string,
  kithCampaignId: string
): Promise<string | null> {
  const row = await db
    .prepare(
      `select k.game_id from kith_links k join memberships m on m.game_id = k.game_id
       where k.kith_campaign_id = ?1 and m.discord_id = ?2 and m.mediator = 1
       order by exists (select 1 from kith_adoptions a where a.game_id = k.game_id
         and a.kith_campaign_id = ?1 and a.discord_id = ?2) desc, k.linked_at, k.game_id limit 1`
    )
    .bind(kithCampaignId, person)
    .first<{ game_id: string }>()
  return row?.game_id ?? null
}

/**
 * Whether Kith names this person so: a Discord id, or `account:<id>` of an
 * account here tied to Kith's account `<id>`. Never this site's own account ids.
 */
export async function kithKnows(db: SharedDb, person: string): Promise<boolean> {
  if (!person.startsWith('account:')) return true
  const tied = await db
    .prepare('select 1 as tied from accounts where central_id = ?1')
    .bind(`kith:${person.slice('account:'.length)}`)
    .first<{ tied: number }>()
  return tied !== null
}
