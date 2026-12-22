/**
 * A hand-over Kith.town took that the Game then didn't make is handed back
 * there (kith.md §11). Each is written down before Kith.town is asked
 * (`kith_hand_backs`), so one cut off anywhere is settled later: hourly
 * (`../crons.ts`), and before the Mediator's next change.
 */

import type { KithBinding } from 'kithtown/client'
import { isKithPerson, siteGateway } from 'kithtown/kith/worker'
import type { GameRoomStub } from '../roomStubs'
import type { SharedDb } from './db'
import { kithLinkOf } from './kith'
import { isRefused, mediatorNow, runsThere } from './kithSay'
import { kithKnows } from './kithSeats'
import { outwardName } from './people'

export type HandBackDeps = {
  db: SharedDb
  kith: KithBinding
  game: (gameId: string) => Pick<GameRoomStub, 'republish'>
}

type Owed = {
  game_id: string
  kith_campaign_id: string | null
  discord_id: string
  asked_by: string | null
  ran_before: number
  owed_at: number
}

/** One hand-over written down: nobody else settles it while it is under way. */
export type HandOver = {
  /** It stands on both sides, or on neither. */
  done: () => Promise<void>
  /** The Game kept its Mediator: handed back now, or left to be. */
  back: () => Promise<void>
  /** Whether Kith made it isn't known: the Mediator's next change finds out, or the hourly run. */
  unsure: () => Promise<void>
}

const RETRY_MS = 1000

/** How long a hand-over, or a try at handing one back, is left alone. */
const HELD_MS = 60_000

/** Written down before Kith is asked; null while another of the Game's is under way, or may be. */
export async function writeHandOver(
  deps: HandBackDeps,
  gameId: string,
  campaignId: string | null,
  to: { person: string; ranBefore: boolean; askedBy: string },
  now = Date.now()
): Promise<HandOver | null> {
  const owed = await deps.db
    .prepare(
      `insert into kith_hand_backs (game_id, kith_campaign_id, discord_id, asked_by, ran_before, owed_at, free_at)
       values (?1, ?2, ?3, ?7, ?4, ?5, ?6)
       on conflict (game_id) do update set kith_campaign_id = excluded.kith_campaign_id,
         discord_id = excluded.discord_id, asked_by = excluded.asked_by, ran_before = excluded.ran_before,
         owed_at = excluded.owed_at, free_at = excluded.free_at
       where kith_hand_backs.free_at <= ?5
         and kith_hand_backs.discord_id = excluded.discord_id returning *`
    )
    .bind(gameId, campaignId, to.person, to.ranBefore ? 1 : 0, now, now + HELD_MS, to.askedBy)
    .first<Owed>()
  if (owed === null) return null
  return {
    done: () => forget(deps.db, owed),
    back: async () => {
      for (const pause of [0, RETRY_MS, 2 * RETRY_MS]) {
        if (pause > 0) await new Promise(resolve => setTimeout(resolve, pause))
        const back = await handBack(deps, owed)
        if (back === 'settled') return forget(deps.db, owed)
        // `none` too: Kith may still be making it.
        if (back !== 'unsaid') break
      }
      await letGo(deps.db, owed)
    },
    unsure: () => letGo(deps.db, owed)
  }
}

const forget = async (db: SharedDb, owed: Owed): Promise<void> => {
  await db
    .prepare('delete from kith_hand_backs where game_id = ?1 and owed_at = ?2')
    .bind(owed.game_id, owed.owed_at)
    .run()
}

const letGo = async (db: SharedDb, owed: Owed): Promise<void> => {
  await db
    .prepare('update kith_hand_backs set free_at = ?3 where game_id = ?1 and owed_at = ?2')
    .bind(owed.game_id, owed.owed_at, Date.now())
    .run()
}

/**
 * How a hand-back stands. `none`: there was nothing to give back, or not yet, for a hand-over
 * Kith may still be making; `unknown`: Kith can't name the Mediator until they sign in there;
 * `elsewhere`: another game site has the campaign too, and holds it; `unsaid`: Kith didn't say.
 */
type Back = 'settled' | 'none' | 'unknown' | 'elsewhere' | 'unsaid'

/** Kith asked once to give the campaign to whoever runs the Game. */
async function handBack(deps: HandBackDeps, owed: Owed): Promise<Back> {
  const { db, kith, game } = deps
  const { game_id: gameId, discord_id: ran } = owed
  try {
    // One written down before the two were linked is asked of the campaign linked since.
    const campaignId = owed.kith_campaign_id ?? (await kithLinkOf(db, gameId))
    // The room's own word on who runs it, whatever the shared rows missed.
    await game(gameId).republish()
    // Who asked, of several, or who another hand-over at once gave it to. A campaign has one GM from a
    // hand-over on, so one Kith had beside them plays it.
    const by = owed.asked_by ?? ''
    const now = await mediatorNow(db, gameId, { person: by, discordId: await outwardName(db, by) })
    const about = { siteCampaignId: gameId, ...(campaignId === null ? {} : { campaignId }) }
    // Running it before, they would hand on what they were never given: only if the Mediator lost it.
    const never = async (name: string) =>
      owed.ran_before === 1 && (await runsThere(kith, name, about))
    if (now === null || now.person === ran) return 'settled'
    if (!isKithPerson(now.discordId) || !(await kithKnows(db, now.discordId))) return 'unknown'
    if (await never(now.discordId)) return 'none'
    const { outcome } = await siteGateway(kith, await outwardName(db, ran)).siteCampaignChanged({
      ...about,
      gm: now.discordId
    })
    if (outcome === 'later') throw new Error(outcome)
    if (outcome === 'unknown-gm') return 'unknown'
    return outcome === 'changed' ? 'settled' : outcome
  } catch (error) {
    console.warn(`[kith] ${gameId} was not handed back`, error)
    return isRefused(error) ? 'settled' : 'unsaid'
  }
}

/**
 * What is owed for a Game tried once, before its next change, which only `unsaid` stands in the
 * way of. One Kith may still be making, or whose Mediator it can't name yet, is kept for the
 * hourly run: `none`, `unknown` and `elsewhere`.
 */
export async function payHandBack(
  deps: HandBackDeps,
  gameId: string,
  now = Date.now()
): Promise<Back> {
  const owed = await deps.db
    .prepare(
      'update kith_hand_backs set free_at = ?3 where game_id = ?1 and free_at <= ?2 returning *'
    )
    .bind(gameId, now, now + HELD_MS)
    .first<Owed>()
  if (owed === null) {
    const held = await deps.db
      .prepare('select 1 as held from kith_hand_backs where game_id = ?1')
      .bind(gameId)
      .first()
    return held === null ? 'settled' : 'unsaid'
  }
  const back = await handBack(deps, owed)
  if (back === 'settled' || (back === 'none' && owed.owed_at <= now - HELD_MS)) {
    await forget(deps.db, owed)
    return 'settled'
  }
  await letGo(deps.db, owed)
  return back
}

/**
 * The hourly run: hand-backs still owed, those longest untried first, but none so new that
 * Kith may still be making the hand-over.
 */
export async function payHandBacks(deps: HandBackDeps, now = Date.now()): Promise<void> {
  const { results } = await deps.db
    .prepare(
      'select game_id from kith_hand_backs where free_at <= ?1 and owed_at <= ?2 order by free_at limit 20'
    )
    .bind(now, now - HELD_MS)
    .all<{ game_id: string }>()
  // Each held from when it is taken up, however long the ones before it took.
  for (const { game_id } of results)
    await payHandBack(deps, game_id, Math.max(now, Date.now())).catch((error: unknown) =>
      console.warn(`[kith] ${game_id}'s hand-back was not settled`, error)
    )
}

/** Whether a Game may go: nothing is left that a try in a moment could hand back. */
export async function nothingOwed(deps: HandBackDeps, gameId: string): Promise<boolean> {
  const back = await payHandBack(deps, gameId)
  return back !== 'none' && back !== 'unsaid'
}

/**
 * The same for `person`'s account, of what they were handed on Kith and the Game kept from
 * them: nobody could hand it back once they are gone.
 */
export async function payAllOf(deps: HandBackDeps, person: string): Promise<boolean> {
  const { results } = await deps.db
    .prepare('select game_id from kith_hand_backs where discord_id = ?1')
    .bind(person)
    .all<{ game_id: string }>()
  for (const { game_id } of results) if (!(await nothingOwed(deps, game_id))) return false
  return true
}
