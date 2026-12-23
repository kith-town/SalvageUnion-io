/**
 * Coming off a Game here (kith.md §8): a player leaves, or its Mediator removes
 * them, and Kith.town is told so they come off the campaign there and on every
 * other site it is on. What Kith has not heard yet waits in `kith_leaves`, told
 * after the answer and again by the hourly job (`../crons.ts`). And the other way
 * round: somebody who came off the Kith table comes off the Game (`unseat`).
 */

import type { KithBinding } from 'kithtown/client'
import { KithError } from 'kithtown/client'
import type { UnseatInput } from 'kithtown/kith/worker'
import {
  isKithPerson,
  kithNames,
  ProvisionRefusal,
  seatedOf,
  siteGateway
} from 'kithtown/kith/worker'
import type { Sql } from 'kithtown/worker/d1'
import type { GameActAnswer } from '../../rooms/game/acts'
import type { GameRoomStub } from '../roomStubs'
import type { SharedDb } from './db'
import { gameFor, kithKnows, noteJoined, noteKithRemoval, playsHere, seatAt } from './kithSeats'
import { personHere } from './kithSite'
import type { Named } from './people'
import { outwardName } from './people'

/** How many the hourly job tells in one go. */
const MAX_TOLD = 25

type Seat = { gameId: string; person: string }

/** What telling Kith reaches, and whether it may outlive the answer. */
export type LeavesDeps = {
  db: SharedDb
  game(gameId: string): {
    act(actor: string, name: 'membership', args: never): Promise<GameActAnswer<unknown>>
    republish(): Promise<unknown>
    tellKith(person: string): Promise<unknown>
  }
  kith?: KithBinding | undefined
  waitUntil?: ((work: Promise<unknown>) => void) | undefined
}

/** Whether they are in the Game and mediate it, and since when, by its own room; null when not in it. */
async function memberOf(
  deps: Pick<LeavesDeps, 'game'>,
  { gameId, person }: Seat
): Promise<{ mediator: boolean; joinedAt: number } | null> {
  const answer = await deps.game(gameId).act(person, 'membership', undefined as never)
  if (!answer.ok) throw new Error(`membership: ${answer.refusal}`)
  return answer.value as { mediator: boolean; joinedAt: number } | null
}

/** When this player joined; null for its Mediator, and for anybody not in it. */
async function playerSince(deps: Pick<LeavesDeps, 'game'>, seat: Seat): Promise<number | null> {
  const member = await memberOf(deps, seat)
  return member === null || member.mediator ? null : member.joinedAt
}

/**
 * Note that a player is coming off the Game, for Kith.town to hear (`tellLeft`),
 * when the campaign there seats its players in this Game. Its Mediator, and
 * somebody not in it, note nothing. Before the room lets them go, so Kith seating
 * them at that moment can't slip in between; one that can't be noted throws, and
 * nobody has gone anywhere yet. Answers how to note it again once they are off: they
 * may have followed the invite as this began, which cleared it.
 */
async function noteLeaving(
  deps: Pick<LeavesDeps, 'db' | 'game'>,
  seat: Seat,
  removed: boolean,
  now = Date.now()
): Promise<(() => Promise<void>) | null> {
  const { db } = deps
  const { gameId } = seat
  const link = await db
    .prepare('select kith_campaign_id from kith_links where game_id = ?1')
    .bind(gameId)
    .first<{ kith_campaign_id: string }>()
  if (link === null || (await playerSince(deps, seat)) === null) return null
  if (!(await seatsHere(db, link.kith_campaign_id, gameId))) return null
  const note = () => writeLeft(db, seat, link.kith_campaign_id, removed, now)
  await note()
  return note
}

/**
 * Take `seat` off the Game as `actor`: a player leaving, or its Mediator removing them, which
 * Kith.town hears of after the answer. Answers the room's own yes or refusal.
 */
export async function dismissed(
  deps: Omit<LeavesDeps, 'game'> & {
    game(gameId: string): Pick<GameRoomStub, 'act' | 'dismiss' | 'republish' | 'tellKith'>
  },
  actor: string,
  seat: Seat
): Promise<Awaited<ReturnType<GameRoomStub['dismiss']>>> {
  const room = deps.game(seat.gameId)
  const removed = seat.person !== actor
  // Only its Mediator removes anybody: a removal the room will refuse is never noted.
  const may =
    !removed || (await memberOf(deps, { gameId: seat.gameId, person: actor }))?.mediator === true
  const leaving = may ? await noteLeaving(deps, seat, removed) : null
  const answer = await room.dismiss(actor, seat.person)
  if (!answer.ok) {
    // Still in it, or off already by another call: `tellLeft` sees which.
    if (leaving !== null) await tellLeftAfter(deps, seat)
    return answer
  }
  if (removed) await noteKithRemoval(deps.db, seat.gameId, outwardName(deps.db, seat.person), true)
  await room.republish()
  if (leaving !== null) {
    await leaving().catch(() => undefined)
    await tellLeftAfter(deps, seat)
  }
  return answer
}

/** Whether the Kith table seats its players in this Game, and no other. */
async function seatsHere(db: SharedDb, kithCampaignId: string, gameId: string): Promise<boolean> {
  const game = await gameFor(db, kithCampaignId)
  return game !== null && game !== 'ambiguous' && game.gameId === gameId
}

async function forgetLeft(db: SharedDb, { gameId, person }: Seat, leftAt: number): Promise<void> {
  await db
    .prepare('delete from kith_leaves where game_id = ?1 and person = ?2 and left_at = ?3')
    .bind(gameId, person, leftAt)
    .run()
}

async function writeLeft(
  db: SharedDb,
  { gameId, person }: Seat,
  kithCampaignId: string,
  removed: boolean,
  now: number
): Promise<void> {
  await db
    .prepare(
      `insert into kith_leaves (game_id, person, kith_campaign_id, removed, left_at)
       values (?1, ?2, ?3, ?4, ?5)
       on conflict (game_id, person) do update set kith_campaign_id = excluded.kith_campaign_id,
         removed = excluded.removed, left_at = excluded.left_at`
    )
    .bind(gameId, person, kithCampaignId, removed ? 1 : 0, now)
    .run()
}

/** `noteJoined`, tried twice: a join never fails for want of Kith's note of it. */
export async function noteCameIn(
  db: SharedDb,
  gameId: string,
  person: string,
  invited: boolean
): Promise<void> {
  const note = () => noteJoined(db, gameId, person, { invited })
  await note()
    .catch(note)
    .catch(error => console.warn(`[kith] a join of ${gameId} was not noted`, error))
}

/** Run after the answer where the request allows: Kith calls back here (`KithSite.seated`). */
async function after(deps: LeavesDeps, work: Promise<unknown>): Promise<void> {
  if (deps.waitUntil) deps.waitUntil(work)
  else await work
}

/**
 * A player who followed the Game's own invite, or whose page opened, takes their
 * seat at the linked Kith table too; whether Kith seated them. One who came off the
 * Game while Kith was at it is taken off there again.
 */
export async function seatOnKith(
  deps: Omit<LeavesDeps, 'waitUntil'>,
  gameId: string,
  who: Named
): Promise<boolean> {
  const { db, kith } = deps
  if (kith === undefined) return false
  const answer = await seatAt(db, kith, gameId, who)
  if (answer !== 'gone') return answer === 'seated'
  const link = await db
    .prepare('select kith_campaign_id from kith_links where game_id = ?1')
    .bind(gameId)
    .first<{ kith_campaign_id: string }>()
  if (link === null) return false
  const removed = await db
    .prepare('select 1 from kith_seat_removals where game_id = ?1 and discord_id = ?2')
    .bind(gameId, who.discordId)
    .first()
  const seat = { gameId, person: who.person }
  await writeLeft(db, seat, link.kith_campaign_id, removed !== null, Date.now())
  await tellLeft(deps, seat)
  return false
}

/**
 * Somebody followed the Game's own invite, for the first time or again, and is noted as having
 * (`noteJoined`): a removal here no longer holds, and Kith.town seats them.
 */
export async function invitedIn(deps: LeavesDeps, gameId: string, who: Named): Promise<void> {
  await noteKithRemoval(deps.db, gameId, who.discordId, false)
  await after(deps, seatWithPilot(deps, gameId, who))
}

/** Seated, their pilot is said again: said while they had no seat there, it went nowhere. (A page does so itself.) */
async function seatWithPilot(
  deps: Omit<LeavesDeps, 'waitUntil'>,
  gameId: string,
  who: Named
): Promise<void> {
  if (await seatOnKith(deps, gameId, who)) await deps.game(gameId).tellKith(who.person)
}

/** {@link tellLeft}, after the answer where the request allows. */
const tellLeftAfter = (deps: LeavesDeps, seat: Seat): Promise<void> =>
  after(deps, tellLeft(deps, seat))

/**
 * Whether Kith's no settles a leaving: they have no seat there, or play here again; and, of a
 * removal, that this site's Mediator may not make it. Any other is about the asking, not the seat.
 */
const settles = (error: unknown, removed: boolean): boolean =>
  error instanceof KithError &&
  (error.status === 404 || error.status === 409 || (removed && error.status === 403))

/** Whether the room let them go already, Kith not told: the shared rows may still list them. */
export async function offAlready(
  deps: Pick<LeavesDeps, 'db' | 'game'>,
  { gameId, person }: Seat
): Promise<boolean> {
  const left = await deps.db
    .prepare('select 1 from kith_leaves where game_id = ?1 and person = ?2')
    .bind(gameId, person)
    .first()
  return left !== null && (await playerSince(deps, { gameId, person })) === null
}

/** Seated here, by their own say just now: Kith.town is to hear so afresh. */
async function sayAgain(db: SharedDb, { gameId, person }: Seat): Promise<void> {
  await db.batch([
    db
      .prepare('delete from kith_seat_asks where game_id = ?1 and discord_id = ?2')
      .bind(gameId, person),
    db
      .prepare('update kith_joins set invited_at = ?3 where game_id = ?1 and person = ?2')
      .bind(gameId, person, Date.now())
  ])
}

/**
 * Tell Kith.town that a player came off a Game here, as them, if it has not heard.
 * Its yes or its no settles it; away or busy, it waits for the next time. Somebody
 * who joined again while Kith was hearing it is seated there again. Never throws.
 */
async function tellLeft(deps: Omit<LeavesDeps, 'waitUntil'>, seat: Seat): Promise<void> {
  const { db, kith } = deps
  if (kith === undefined) return
  const { gameId, person } = seat
  try {
    const left = await db
      .prepare('select * from kith_leaves where game_id = ?1 and person = ?2')
      .bind(gameId, person)
      .first<{ kith_campaign_id: string; removed: number; left_at: number }>()
    if (left === null) return
    // Never off after all (a leaving cut off midway), or back: there is nothing to tell.
    if ((await playerSince(deps, seat)) !== null) return await forgetLeft(db, seat, left.left_at)
    // Kith asks this site whether they still play here, which answers by the shared rows.
    if (await playsHere(db, gameId, person)) await deps.game(gameId).republish()
    const discordId = await outwardName(db, person)
    if (isKithPerson(discordId) && (await kithKnows(db, discordId))) {
      const client = siteGateway(kith, discordId)
      // When they left, in Kith's seconds: a place taken there since stands.
      const leftAt = Math.floor(left.left_at / 1000)
      try {
        await client.leave(
          left.kith_campaign_id,
          left.removed === 1 ? { removed: true, leftAt } : { leftAt }
        )
      } catch (error) {
        if (!settles(error, left.removed === 1)) {
          // Back here meanwhile, and Kith may take them off all the same: their page says so again.
          if ((await playerSince(deps, seat)) !== null) await sayAgain(db, seat)
          throw error
        }
        // Ended here since, or linked to another table, Kith can't ask who mediates it: their
        // leaving is all there is to say. Otherwise its no to a removal stands: the Mediator
        // here is not who runs the campaign there.
        if (left.removed === 1 && !(await seatsHere(db, left.kith_campaign_id, gameId)))
          await client.leave(left.kith_campaign_id, { leftAt }).catch(failed => {
            if (!settles(failed, false)) throw failed
          })
      }
    }
    await forgetLeft(db, seat, left.left_at)
    if ((await playerSince(deps, seat)) === null) return
    await sayAgain(db, seat)
    await seatWithPilot(deps, gameId, { discordId, person })
  } catch (error) {
    console.warn(`[kith] a leaving from ${gameId} is not told yet`, error)
  }
}

/** Before an account is deleted: what Kith.town has not heard of its leavings, told now or never. */
export async function tellLeftBefore(
  deps: Omit<LeavesDeps, 'waitUntil'>,
  person: string
): Promise<void> {
  const { results } = await deps.db
    .prepare('select game_id from kith_leaves where person = ?1')
    .bind(person)
    .all<{ game_id: string }>()
  await Promise.all(results.map(row => tellLeft(deps, { gameId: row.game_id, person })))
}

/** The hourly job: everything Kith.town has not heard yet, a few at a time and in no order. */
export async function tellLeavings(deps: Omit<LeavesDeps, 'waitUntil'>): Promise<void> {
  const { results } = await deps.db
    .prepare('select game_id, person from kith_leaves order by random() limit ?1')
    .bind(MAX_TOLD)
    .all<{ game_id: string; person: string }>()
  await Promise.all(results.map(row => tellLeft(deps, { gameId: row.game_id, person: row.person })))
}

/**
 * `KithSite.unseat`: take a player who left the Kith table, or was taken off it, off
 * the Game here linked to it, as their own leaving would, their units home with them.
 * No removal is kept, so either site's invite brings them back. One who joined here
 * since they left there (`leftAt`) stays. Somebody not in it, or its Mediator, is
 * fine already.
 */
export async function unseat(
  raw: UnseatInput,
  deps: {
    db: SharedDb
    sql: Sql
    game: (gameId: string) => Pick<GameRoomStub, 'act' | 'dismiss' | 'republish' | 'tellKith'>
  }
): Promise<Record<string, never>> {
  const kithCampaignId = seatedOf(raw)?.kithCampaignId
  if (kithCampaignId === undefined || !Number.isFinite(raw.leftAt))
    throw new ProvisionRefusal('Not a Kith table')
  const game = await gameFor(deps.db, kithCampaignId)
  if (game === null || game === 'ambiguous')
    throw new ProvisionRefusal('No one Campaign here is linked to that Kith.town campaign')
  const gm = game.mediator === null ? null : await outwardName(deps.db, game.mediator)
  if (typeof raw.gm !== 'string' || gm !== raw.gm)
    throw new ProvisionRefusal('That Campaign’s Mediator is not the one Kith checked')
  const here = await personHere(deps, kithNames(raw))
  const since =
    here === null ? null : await playerSince(deps, { gameId: game.gameId, person: here.person })
  if (here === null || since === null) return {}
  const joined = await deps.db
    .prepare('select joined_at from kith_joins where game_id = ?1 and person = ?2')
    .bind(game.gameId, here.person)
    .first<{ joined_at: number }>()
  // Joined, or followed the invite again as a member. The second they left in is before it: Kith
  // counts in seconds.
  // Read last: only an invite followed in the instant before the room lets them go is missed,
  // and following it once more brings them back. No removal is kept against them.
  if (Math.max(since, joined?.joined_at ?? 0) >= (raw.leftAt + 1) * 1000) return {}
  const room = deps.game(game.gameId)
  const answer = await room.dismiss(here.person, here.person)
  // Refused, a unit still on its way out say: not a no for Kith to keep, so asked again.
  if (!answer.ok) throw new Error(`unseat: ${answer.refusal}`)
  await room.republish()
  return {}
}
