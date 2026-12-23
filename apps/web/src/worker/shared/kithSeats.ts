/**
 * Seats at a Game's linked Kith table (ADR-070, kith.md §8): who the Mediator
 * took off it, which Game a Kith table is, and a player's seat there, asked at
 * their join or as they open the Game while Kith.town hides it. Their leaving is
 * `./kithLeaves.ts`.
 */

import type { KithBinding } from 'kithtown/client'
import { KithError } from 'kithtown/client'
import { isKithPerson, siteGateway } from 'kithtown/kith/worker'
import type { SharedDb } from './db'
import type { Named } from './people'

/** Kith's answers under 500 that are worth asking again: too slow, too many. */
const BUSY = new Set([408, 429])

/** Whether Kith heard and answered, though it was a no: asking again changes nothing. */
const answered = (error: unknown): error is KithError =>
  error instanceof KithError && error.status < 500 && !BUSY.has(error.status)

/** How long Kith's answer to a seat is kept before a page opening asks again. */
const ASKED_AGAIN_MS = 60 * 60 * 1000

/** How long an invite followed here counts as one, while Kith.town can't answer it. */
const INVITE_COUNTS_MS = 24 * 60 * 60 * 1000

/**
 * The Mediator removed someone here (`removed`), or they came back by the
 * Game's own link: Kith seats nobody the Mediator took off (`KithSite.seat`).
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

/**
 * Somebody joined here just now: by the Mediator's invite (`invited`), which Kith.town
 * is to hear of, or by Kith's own seat. Neither their leaving before nor what Kith
 * answered then stands any more.
 */
export async function noteJoined(
  db: SharedDb,
  gameId: string,
  person: string,
  { invited, now = Date.now() }: { invited: boolean; now?: number }
): Promise<void> {
  await db.batch([
    // Only for a Kith table it is on by now: one linked later was never what they followed.
    db
      .prepare(
        `insert into kith_joins (game_id, person, joined_at, invited_at)
         values (?1, ?2, ?3, case when ?4 and exists (select 1 from kith_links where game_id = ?1)
           then ?3 end)
         on conflict (game_id, person) do update
           set joined_at = excluded.joined_at, invited_at = excluded.invited_at`
      )
      .bind(gameId, person, now, invited ? 1 : 0),
    db.prepare('delete from kith_leaves where game_id = ?1 and person = ?2').bind(gameId, person),
    db
      .prepare('delete from kith_seat_asks where game_id = ?1 and discord_id = ?2')
      .bind(gameId, person)
  ])
}

/**
 * Whether they left the Game here, which Kith has not heard, and have followed no
 * invite there since (`invitedAt`, in seconds). An invite followed since ends the
 * leaving, seated here for it or not: Kith need not hear of it any more.
 */
export async function stillLeft(
  db: SharedDb,
  gameId: string,
  person: string,
  invitedAt: unknown
): Promise<boolean> {
  const left = await db
    .prepare('select left_at from kith_leaves where game_id = ?1 and person = ?2')
    .bind(gameId, person)
    .first<{ left_at: number }>()
  if (left === null) return false
  if (typeof invitedAt !== 'number' || !(left.left_at < invitedAt * 1000)) return true
  await db
    .prepare('delete from kith_leaves where game_id = ?1 and person = ?2 and left_at = ?3')
    .bind(gameId, person, left.left_at)
    .run()
  return false
}

/** Whether `person` plays (not mediates) in the Game, by the rows its room published. */
export async function playsHere(db: SharedDb, gameId: string, person: string): Promise<boolean> {
  const row = await db
    .prepare('select 1 from memberships where game_id = ?1 and discord_id = ?2 and mediator = 0')
    .bind(gameId, person)
    .first()
  return row !== null
}

/** When they followed an invite here that has not put them on the Kith table yet, or null. */
export async function invitedAt(
  db: SharedDb,
  gameId: string,
  person: string
): Promise<number | null> {
  const row = await db
    .prepare('select invited_at from kith_joins where game_id = ?1 and person = ?2')
    .bind(gameId, person)
    .first<{ invited_at: number | null }>()
  return row?.invited_at ?? null
}

/** They are on the Kith table, as asked at `asked`: an invite followed here by then is done with. */
export async function inviteSeenTo(
  db: SharedDb,
  gameId: string,
  person: string,
  asked: number
): Promise<void> {
  await db
    .prepare(
      'update kith_joins set invited_at = null where game_id = ?1 and person = ?2 and invited_at <= ?3'
    )
    .bind(gameId, person, asked)
    .run()
}

/** Kith's answer to a seat at `kithCampaignId`, kept (`kith_seat_asks`): seated, or its words for refusing. */
export async function keepSeatAnswer(
  db: SharedDb,
  gameId: string,
  person: string,
  kithCampaignId: string,
  { asked, refusal = null }: { asked: number; refusal?: string | null }
): Promise<void> {
  await db
    .prepare(
      `insert into kith_seat_asks (game_id, discord_id, kith_campaign_id, answered_at, refusal)
       values (?1, ?2, ?3, ?4, ?5)
       on conflict (game_id, discord_id, kith_campaign_id) do update
         set answered_at = excluded.answered_at, refusal = excluded.refusal`
    )
    .bind(gameId, person, kithCampaignId, asked, refusal)
    .run()
  if (refusal === null) await inviteSeenTo(db, gameId, person, asked)
}

/** Kith.town's words for refusing this player a seat, as last kept. */
export async function seatRefusal(
  db: SharedDb,
  gameId: string,
  person: string,
  kithCampaignId: string
): Promise<string | null> {
  const row = await db
    .prepare(
      `select refusal from kith_seat_asks
       where game_id = ?1 and discord_id = ?2 and kith_campaign_id = ?3`
    )
    .bind(gameId, person, kithCampaignId)
    .first<{ refusal: string | null }>()
  return row?.refusal ?? null
}

/** How Kith answered a seat asked for a player here (`seatAt`). */
export type SeatAnswer = 'seated' | 'gone' | 'no'

/**
 * Seat a player here at the Game's Kith table too (kith.md §8). Never throws: Kith
 * away or refusing never undoes the seat here. Only from the Game Kith reads
 * (`KithSite.seated` answers for it), since Kith checks the seat there first.
 *
 * One who followed the invite here (`kith_joins.invited_at`) is said to have,
 * until they are on the Kith table, for a day at most. Otherwise only their page
 * opened, and Kith puts back nobody who has left there. Asked at most hourly while
 * Kith's answer is kept (`kith_seat_asks`; following the invite clears it), so a no
 * for now, a full table say, is asked again. A 404 is not kept: Kith answers it too
 * when it could not check the seat with this site. `gone`: they came off the Game
 * here while Kith was at it, and it may have seated them all the same.
 */
export async function seatAt(
  db: SharedDb,
  kith: KithBinding,
  gameId: string,
  { discordId, person }: Named
): Promise<SeatAnswer> {
  if (!isKithPerson(discordId)) return 'no'
  const asked = Date.now()
  try {
    if (!(await kithKnows(db, discordId))) return 'no'
    const link = await db
      .prepare('select kith_campaign_id from kith_links where game_id = ?1')
      .bind(gameId)
      .first<{ kith_campaign_id: string }>()
    if (link === null) return 'no'
    const kithCampaignId = link.kith_campaign_id
    const game = await gameFor(db, kithCampaignId)
    if (game === null || game === 'ambiguous' || game.gameId !== gameId) return 'no'
    if (!(await playsHere(db, gameId, person))) return 'no'
    const mark = await invitedAt(db, gameId, person)
    const kept = await db
      .prepare(
        `select refusal from kith_seat_asks where game_id = ?1 and discord_id = ?2
           and kith_campaign_id = ?3 and answered_at > ?4`
      )
      .bind(gameId, person, kithCampaignId, asked - ASKED_AGAIN_MS)
      .first<{ refusal: string | null }>()
    // A yes may be the seat asked at their join, landed since the page read the table.
    if (kept !== null) return kept.refusal === null ? 'seated' : 'no'
    /** Kith's answer, unless they followed the invite while it was on its way: that one's counts. */
    const keep = async (refusal: string | null) => {
      if ((await invitedAt(db, gameId, person)) !== mark) return
      await keepSeatAnswer(db, gameId, person, kithCampaignId, { asked, refusal })
    }
    let failed: unknown
    try {
      const invited = mark !== null && mark > asked - INVITE_COUNTS_MS
      await siteGateway(kith, discordId).seat(kithCampaignId, { invited })
    } catch (error) {
      // Kith's own no (left, removed, full, ended) stands for a while.
      if (error instanceof KithError && error.status === 409) await keep(error.message)
      if (answered(error)) throw error
      failed = error
    }
    if (!(await playsHere(db, gameId, person))) return 'gone'
    if (failed !== undefined) throw failed
    await keep(null)
    return 'seated'
  } catch (error) {
    console.warn(`[kith] seat at the Kith table for ${gameId} failed`, error)
    return 'no'
  }
}
