import type { BotRelay } from 'game-domain/botWire'
import type { RelayClient, RelayPostResult } from 'kithtown/bot/relay'
import { relayClient } from 'kithtown/bot/relay'
import type { KithBinding } from 'kithtown/client'
import type { StoppedAnswer } from 'kithtown/kith/worker'
import { KITH_CAMPAIGN_ID, stoppedOf } from 'kithtown/kith/worker'
import type { StopHeard } from '../../rooms/game/safety'
import { reportError } from '../errorReports'
import type { SharedDb } from './db'
import { linkedKith } from './kithAway'
import { outwardName } from './people'

/**
 * A Game room's posts to the table's Discord channel, through the bot Worker's
 * relay (`apps/discord-bot/src/worker/relay.ts`): the Stop Sign (the bot's
 * fixed words), the Mediator's alert (Tell the table, its words) and the
 * table's events (what members did, one line each). While a
 * channel is bound everything posts there, with no opt-in; unbinding is how it
 * stops.
 *
 * The channel is the one Kith.town gave the Game, else the one its Mediator
 * bound (`./channelBindings.ts`), or, with neither, a table runner's own. Never whoever showed the Stop
 * Sign's: their channel would name them, and the Stop Sign never says who.
 *
 * The posts are the kit's relay (`kithtown/bot/relay`); the bot sets each in
 * its own containers. `BOT` is the Worker's service binding to the bot (`cloudflare.config.ts`);
 * unbound, nothing posts and the log says why. The table has
 * already seen it in Play by then; one that did not land is logged, and
 * answered (`Heard`) for the room to tell its Mediator.
 */

/** What posting needs from the Worker's environment. */
export type StopSignEnv = { SHARED?: SharedDb; BOT?: BotRelay; KITH?: KithBinding }

/**
 * Whether the table's channel got a post: `none` when it has no channel, or
 * this Worker no way to post; `missed`, why, and whether trying again may help.
 */
export type Heard = 'landed' | 'none' | { missed: string; again: boolean }

/** The Kith.town campaign a Game is linked to, and what Kith.town calls `person`; null with neither. */
export async function kithOf(
  env: StopSignEnv,
  gameId: string,
  person: string
): Promise<{ campaign: string; viewer: string } | null> {
  if (!env.SHARED || !env.KITH) return null
  try {
    const campaign = await linkedKith(env.SHARED, gameId)
    return campaign === null ? null : { campaign, viewer: await outwardName(env.SHARED, person) }
  } catch (error) {
    // The bot posts instead: better twice than not at all.
    reportError(error, { where: 'room.stopSign' })
    return null
  }
}

/** The Stop Sign, to the table's channel. */
export function postStopSign(
  env: StopSignEnv,
  gameId: string,
  /** The table runners' Discord ids, whose own channel stands in for an unbound Game's. */
  runners: readonly string[] = []
): Promise<Heard> {
  return postToTable(env, gameId, runners, 'stopSign', (relay, channelId) =>
    relay.stop({ channelId })
  )
}

/** The Mediator's alert (Tell the table), to the table's channel. */
export function postTableAlert(
  env: StopSignEnv,
  gameId: string,
  message: string,
  runners: readonly string[] = []
): Promise<Heard> {
  return postToTable(env, gameId, runners, 'alert', (relay, channelId) =>
    relay.alert({ channelId, message })
  )
}

/**
 * The table's events (`rooms/game/events.ts`), to the Game's bound channel
 * only: with none bound nothing posts, since a runner's own channel is theirs
 * and not the table's log. The Stop Sign's own lines are the exception and
 * name `runners`: they follow the sign to a runner's channel, or its last word
 * there would be that the table is stopped.
 */
export function postTableEvents(
  env: StopSignEnv,
  gameId: string,
  lines: readonly string[],
  runners: readonly string[] = []
): Promise<Heard> {
  return postToTable(env, gameId, runners, 'events', (relay, channelId) =>
    relay.events({ channelId, lines: [...lines] })
  )
}

async function postToTable(
  env: StopSignEnv,
  gameId: string,
  runners: readonly string[],
  what: string,
  post: (relay: RelayClient, channelId: string) => Promise<RelayPostResult>
): Promise<Heard> {
  if (!env.BOT || !env.SHARED) {
    console.error(`[${what}] SHARED and BOT must both be bound to post`)
    return 'none'
  }
  let channelId: string | null
  try {
    channelId = await tableChannel(env.SHARED, gameId, runners)
  } catch (error) {
    // Not `none`: there may be a channel, and it did not get this.
    reportError(error, { where: 'room.discord' })
    return { missed: 'The channel could not be looked up.', again: true }
  }
  if (channelId === null) return 'none'
  const answer = await post(relayClient(env.BOT), channelId)
  if (answer.ok) return 'landed'
  const { status, message } = answer
  console.warn(`[${what}] post to ${channelId} failed (${status})`, message)
  return { missed: message, again: status === null || status === 429 || status >= 500 }
}

/**
 * The Game's channel for news, Kith.town's before the Mediator's, else the
 * first table runner's own (solo) one; null when there is none. Read here, not through `channelBindings.ts`, whose
 * Game reads pull the link previews' components into the room's bundle.
 */
async function tableChannel(
  db: SharedDb,
  gameId: string,
  runners: readonly string[]
): Promise<string | null> {
  const game = await db
    .prepare(
      'select channel_id as channelId from channel_bindings where game_id = ?1 order by from_kith desc'
    )
    .bind(gameId)
    .first<{ channelId: string }>()
  if (game !== null) return game.channelId
  for (const runner of runners) {
    const own = await db
      .prepare(
        'select channel_id as channelId from channel_bindings where game_id is null and bound_by = ?1'
      )
      .bind(runner)
      .first<{ channelId: string }>()
    if (own !== null) return own.channelId
  }
  return null
}

/** The Games here linked to a Kith.town campaign. */
async function gamesOn(db: SharedDb, kithCampaignId: string): Promise<string[]> {
  const { results } = await db
    .prepare('select game_id from kith_links where kith_campaign_id = ?1')
    .bind(kithCampaignId)
    .all<{ game_id: string }>()
  return results.map(row => row.game_id)
}

/** Whether a Kith.town campaign is played here (`KithSite.linked`): asked before it says who pressed. */
export async function stopLinked(db: SharedDb, raw: unknown): Promise<boolean> {
  const { kithCampaignId } = (raw ?? {}) as { kithCampaignId?: unknown }
  if (typeof kithCampaignId !== 'string' || !KITH_CAMPAIGN_ID.test(kithCampaignId)) return false
  return (await gamesOn(db, kithCampaignId)).length > 0
}

/**
 * Kith.town's word on a campaign's Stop Sign (`KithSite.stopped`): up or down
 * on every screen of its Games as it is there. Answers with what was lifted
 * here that Kith.town still has up.
 */
export async function stopHeard(
  raw: unknown,
  deps: {
    db: SharedDb
    /** Who somebody Kith.town names is here (`personHere`). */
    person(names: readonly string[]): Promise<{ person: string } | null>
    game(gameId: string): { hearStop(told: StopHeard): Promise<string[]> }
  }
): Promise<StoppedAnswer> {
  const told = stoppedOf(raw)
  if (told === null) throw new Error('not a Stop Sign')
  const gameIds = await gamesOn(deps.db, told.kithCampaignId)
  const named = async (names: readonly string[]) => (await deps.person(names))?.person ?? null
  const up = await Promise.all(
    told.up.map(async ({ id, name, names, gm }) => ({
      id,
      name,
      account: await named(names),
      gm: await named(gm)
    }))
  )
  const lifted = await Promise.all(
    gameIds.map(gameId => deps.game(gameId).hearStop({ rev: told.rev, up }))
  )
  return { ok: true, lifted: [...new Set(lifted.flat())] }
}
