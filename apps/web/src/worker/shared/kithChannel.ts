/**
 * A Kith table's Discord channel, as the Game linked to it has it (kith.md §3):
 * beside the one its Mediator binds for rolls, followed as Kith.town's changes.
 */

import type { ManagedTable } from 'kithtown/client'
import { bindChannel, bindingBy } from './channelBindings'
import type { SharedDb } from './db'
import type { KithDeps } from './kith'
import { kithLinkOf } from './kith'
import { gameFor } from './kithSeats'
import type { Named } from './people'
import { bindablePlaces } from './pickedChannel'

/** How long before the bot is asked again about a channel that could not be bound. */
const TRY_AGAIN_MS = 3_600_000

/** What an ask made before an unlink, or another link, learned is not noted over what stands now. */
const STILL_LINKED =
  'exists (select 1 from kith_links where game_id = ?1 and kith_campaign_id = ?2)'

type Given = { channel_id: string | null; tried_id: string | null; tried_at: number | null }

/**
 * Bind the Kith table's Discord channel to the Game, as its copy names it or its
 * Mediator opens its page. Each channel Kith gives is bound once (`kith_channels`), so an
 * unbind afterwards holds until Kith's channel changes; the change then takes
 * the place of the channel Kith gave before. The channel the Mediator bound by
 * hand stays as it is, the same one as Kith's too. Never a channel (or its
 * category) another Game or somebody's solo play holds, and only one the bot
 * says, now, the Mediator can see (`bindablePlaces`, as the picker asks). Best effort: a Game plays on whether or not it is bound.
 */
export async function bindKithChannel(
  deps: Pick<KithDeps, 'db' | 'bot'>,
  who: Named,
  gameId: string,
  { campaignId, channelId }: { campaignId: string; channelId: string },
  now = Date.now()
): Promise<void> {
  try {
    const given = await deps.db
      .prepare(
        'select channel_id, tried_id, tried_at from kith_channels where game_id = ?1 and kith_campaign_id = ?2'
      )
      .bind(gameId, campaignId)
      .first<Given>()
    if (given?.channel_id === channelId) return
    // Its own already: bound by hand, it takes the news too, in place of the one given before.
    if ((await bindingBy(deps.db, 'channel', channelId))?.game_id === gameId) {
      await deps.db
        .prepare(
          `delete from channel_bindings where game_id = ?1 and from_kith = 1 and channel_id != ?3
           and ${STILL_LINKED}`
        )
        .bind(gameId, campaignId, channelId)
        .run()
      return await gave(deps, gameId, campaignId, channelId)
    }
    const has = await bindingBy(deps.db, 'kith', gameId)
    if (given?.tried_id === channelId && now - (given.tried_at ?? 0) < TRY_AGAIN_MS) return
    if (await bound(deps, who, gameId, campaignId, channelId, has?.channel_id))
      return await gave(deps, gameId, campaignId, channelId)
    await deps.db
      .prepare(
        `insert into kith_channels (game_id, kith_campaign_id, tried_id, tried_at)
         select ?1, ?2, ?3, ?4 where ${STILL_LINKED}
         on conflict (game_id) do update set
           channel_id = iif(kith_campaign_id = excluded.kith_campaign_id, channel_id, null),
           kith_campaign_id = excluded.kith_campaign_id,
           tried_id = excluded.tried_id, tried_at = excluded.tried_at`
      )
      .bind(gameId, campaignId, channelId, now)
      .run()
  } catch (error) {
    console.warn('[kith] binding the Kith table’s channel failed', error)
  }
}

/** Kith's channel is the Game's: not given again. */
async function gave(
  deps: Pick<KithDeps, 'db'>,
  gameId: string,
  campaignId: string,
  channelId: string
): Promise<void> {
  await deps.db
    .prepare(
      `insert into kith_channels (game_id, kith_campaign_id, channel_id)
       select ?1, ?2, ?3 where ${STILL_LINKED}
       on conflict (game_id) do update set kith_campaign_id = excluded.kith_campaign_id,
         channel_id = excluded.channel_id, tried_id = null, tried_at = null`
    )
    .bind(gameId, campaignId, channelId)
    .run()
}

/** Binds it in place of `was`, where it is free and the Mediator can see it: whether it did. */
async function bound(
  deps: Pick<KithDeps, 'db' | 'bot'>,
  who: Named,
  gameId: string,
  campaignId: string,
  channelId: string,
  was: string | undefined
): Promise<boolean> {
  if ((await bindingBy(deps.db, 'channel', channelId)) !== null) return false
  const { servers } = await bindablePlaces(deps.bot, who.discordId)
  for (const server of servers) {
    const channel = server.channels.find(c => c.channelId === channelId)
    if (channel === undefined) continue
    // Binding into a category another Game holds would take it from that Game.
    if (channel.categoryId !== null) {
      const held = await deps.db
        .prepare(
          'select 1 as yes from channel_bindings where category_id = ?1 and game_id is not null and game_id != ?2'
        )
        .bind(channel.categoryId, gameId)
        .first<{ yes: number }>()
      if (held !== null) return false
    }
    // The bot may take seconds: one bound meanwhile stays, here or for another Game,
    // and an unlink binds nothing.
    if ((await bindingBy(deps.db, 'channel', channelId)) !== null) return false
    if ((await bindingBy(deps.db, 'kith', gameId))?.channel_id !== was) return false
    if ((await kithLinkOf(deps.db, gameId)) !== campaignId) return false
    const { ok } = await bindChannel(deps.db, who.person, {
      channelId,
      gameId,
      channelName: channel.name,
      categoryId: channel.categoryId,
      guildId: server.guildId,
      fromKith: true
    })
    return ok
  }
  return false
}

/**
 * As its Mediator opens the Game's page: a channel picked or changed on Kith.town since
 * it was linked. Of several Games linked to one table, only the table's own (`gameFor`)
 * follows it, or they would take it from each other.
 */
export async function followKithChannel(
  deps: Pick<KithDeps, 'db' | 'bot'>,
  who: Named,
  gameId: string,
  table: ManagedTable
): Promise<void> {
  const game = await gameFor(deps.db, table.campaignId)
  if (game === null || game === 'ambiguous' || game.gameId !== gameId) return
  if (!table.runs || table.channel === null) return
  const { campaignId, channel } = table
  await bindKithChannel(deps, who, gameId, { campaignId, channelId: channel.channelId })
}

/** Kith.town names no channel for the Game any more: its own goes, and the one bound by hand stays. */
export async function clearKithChannel(db: SharedDb, gameId: string): Promise<void> {
  await db.batch([
    db.prepare('delete from channel_bindings where game_id = ?1 and from_kith = 1').bind(gameId),
    db.prepare('delete from kith_channels where game_id = ?1').bind(gameId)
  ])
}
