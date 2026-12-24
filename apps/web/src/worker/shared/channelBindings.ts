/**
 * Discord channel bindings in the shared database. A Game may have two
 * channels: the one its Mediator binds (`/su bind`, or its page), where the
 * dice rolled on its sheets post and nowhere else, and the one Kith.town gives
 * it (`from_kith`, `./kithChannel.ts`), for schedules and news. Its news posts
 * to Kith.town's, else to the Mediator's (`./stopSign.ts`). A binding may also
 * name no Game, one account's solo play from when that had one. The table's
 * keys hold the invariants: a channel holds one binding, a Game has one of
 * each, an account's solo play one.
 *
 * A Game's channel is its Mediator's to bind (`mayBindChannel`), and theirs
 * alone: Discord's Manage Channels is neither needed for it nor a way to bind
 * or take one. Solo play has no Mediator, so in a server its binding takes
 * Manage Channels in the channel (the bot reads it off the interaction and
 * sends it as `manageChannels`); in a DM, where it is absent, nobody needs it.
 *
 * A Game's binding also keeps the Discord category its channel sits in and its
 * server (ADR-068 §6). A category holds one Game: another Game's binding in it
 * is taken only by that Game's Mediator.
 *
 * Binding again moves the binding: the Game's (or the account's) old channel of that kind
 * is released. A channel another Game holds is taken only by that Game's
 * Mediator (ADR-068 §6); one somebody's solo play holds, by whoever bound it
 * or anyone with Manage Channels there. Unbinding asks the same, and also
 * lets a server's moderator clear a Game's channel there: they can stop rolls
 * posting to their channel, never point a Game's rolls anywhere.
 */

import type {
  BindChannelResult,
  BotFailure,
  BotSuccess,
  ChannelBindingSummary,
  UnbindChannelResult
} from 'game-domain/botWire'
import { BIND_NEEDS_MANAGE_CHANNELS } from 'game-domain/botWire'
import { mayBindChannel } from 'game-domain/games/discord'
import type { SharedDb } from './db'
import { membershipOf } from './games'

/** The refusal when the caller names a Game they are not in, or none exists. */
export const GAME_NOT_FOUND = 'That Campaign could not be found, or you are not in it.'

/** The refusal when `/su bind` arrives with no channel to bind. */
export const CHANNEL_NOT_FOUND = 'That channel could not be found.'

/** Discord's own cap on a channel name. */
const CHANNEL_NAME_MAX = 100

/** One binding as stored, with its Game's name. */
type BindingColumns = {
  channel_id: string
  game_id: string | null
  bound_by: string
  channel_name: string | null
  bound_at: number
  game_name: string | null
  from_kith: number
}

const BINDING = `select b.channel_id, b.game_id, b.bound_by, b.channel_name, b.bound_at,
  b.from_kith, g.name as game_name from channel_bindings b left join games g on g.game_id = b.game_id`

/**
 * How a binding is found: by its Game (its Mediator's, or Kith.town's), by the
 * account whose solo play it is, its channel, or a Game's category.
 */
const BINDING_BY = {
  game: 'b.game_id = ?1 and b.from_kith = 0',
  kith: 'b.game_id = ?1 and b.from_kith = 1',
  solo: 'b.game_id is null and b.bound_by = ?1',
  channel: 'b.channel_id = ?1',
  category: 'b.category_id = ?1 and b.game_id is not null'
} as const

function summaryOf(row: BindingColumns): ChannelBindingSummary {
  return {
    channelId: row.channel_id,
    channelName: row.channel_name,
    gameId: row.game_id,
    gameName: row.game_name
  }
}

/** A channel name as stored: trimmed, without a leading `#`, at most Discord's cap; null when empty. */
function channelNameOf(raw: string | null | undefined): string | null {
  const name = (raw ?? '').trim().replace(/^#+/, '').trim().slice(0, CHANNEL_NAME_MAX)
  return name.length === 0 ? null : name
}

/** The binding a Game, an account's solo play (by Discord id), a channel or a category holds; null when none. */
export function bindingBy(
  db: SharedDb,
  by: keyof typeof BINDING_BY,
  value: string
): Promise<BindingColumns | null> {
  return db.prepare(`${BINDING} where ${BINDING_BY[by]}`).bind(value).first<BindingColumns>()
}

/** The channel a Game's Mediator bound, for its rolls and its page; null when none. */
export async function bindingForGame(
  db: SharedDb,
  gameId: string
): Promise<ChannelBindingSummary | null> {
  const row = await bindingBy(db, 'game', gameId)
  return row === null ? null : summaryOf(row)
}

/** The channel an account's solo play is bound to; null when none. */
export async function soloBinding(
  db: SharedDb,
  discordId: string
): Promise<ChannelBindingSummary | null> {
  const row = await bindingBy(db, 'solo', discordId)
  return row === null ? null : summaryOf(row)
}

/** Whether `discordId` may bind over this binding: a Game's Mediator, or a solo binding's manager. */
async function mayTake(
  db: SharedDb,
  discordId: string,
  held: BindingColumns,
  manageChannels: boolean | undefined
) {
  if (held.game_id === null) return manageChannels === true || held.bound_by === discordId
  const member = await membershipOf(db, held.game_id, discordId, { hidden: true })
  return member !== null && mayBindChannel(member)
}

/** Whether `discordId` may unbind this binding: whoever may take it, or the channel's moderator. */
async function mayUnbind(
  db: SharedDb,
  discordId: string,
  held: BindingColumns,
  manageChannels: boolean | undefined
) {
  return manageChannels === true || (await mayTake(db, discordId, held, manageChannels))
}

/**
 * Bind `channelId` to Game `gameId` or, with null, to the account's solo
 * play, keeping the channel's name so its page can show it. Binding a channel to
 * what it already holds changes nothing but its name. Kith.town's own channel bound
 * by hand becomes the Mediator's, and takes both rolls and news.
 */
export async function bindChannel(
  db: SharedDb,
  discordId: string,
  args: {
    channelId: string
    gameId: string | null
    channelName?: string | null
    manageChannels?: boolean
    /** The Discord category the channel sits in; null outside one. */
    categoryId?: string | null
    /** The server the channel is in; null in a DM. */
    guildId?: string | null
    /** Kith.town gives it to the Game, beside the one its Mediator binds. */
    fromKith?: boolean
  },
  now = Date.now()
): Promise<BotFailure | BotSuccess<BindChannelResult>> {
  const { channelId, gameId, manageChannels } = args
  // Only a Game's binding covers a category: solo play is one channel.
  const categoryId = gameId === null ? null : (args.categoryId ?? null)
  const guildId = args.guildId ?? null
  const fromKith = args.fromKith === true ? 1 : 0
  const channelName = channelNameOf(args.channelName)
  if (gameId === null && manageChannels === false) {
    return { ok: false, reason: 'forbidden', message: BIND_NEEDS_MANAGE_CHANNELS }
  }
  if (gameId !== null) {
    const member = await membershipOf(db, gameId, discordId)
    if (member === null) return { ok: false, reason: 'not-found', message: GAME_NOT_FOUND }
    if (!mayBindChannel(member)) {
      return {
        ok: false,
        reason: 'forbidden',
        message: 'Only the Campaign’s Mediator can bind a channel to it.'
      }
    }
  }

  const held = await bindingBy(db, 'channel', channelId)
  const sameTarget =
    held !== null &&
    (gameId === null
      ? held.game_id === null && held.bound_by === discordId
      : held.game_id === gameId && held.from_kith === fromKith)
  const categoryHeld = await categoryHolders(db, categoryId, gameId)
  // Manage Channels was read in THIS channel, never in the other Game's:
  // taking the category from it needs a standing in that Game's binding.
  for (const other of categoryHeld) {
    if (!(await mayTake(db, discordId, other, manageChannels))) {
      return {
        ok: false,
        reason: 'forbidden',
        message: 'This channel’s category is already bound to another Campaign.'
      }
    }
  }
  if (held !== null && sameTarget && categoryHeld.length === 0) {
    await db
      .prepare(
        `update channel_bindings set channel_name = coalesce(?1, channel_name),
         category_id = ?2, guild_id = coalesce(?3, guild_id) where channel_id = ?4`
      )
      .bind(channelName, categoryId, guildId, channelId)
      .run()
    return {
      ok: true,
      binding: summaryOf({ ...held, channel_name: channelName ?? held.channel_name }),
      previousChannelId: null
    }
  }
  if (held !== null && !(await mayTake(db, discordId, held, manageChannels))) {
    return {
      ok: false,
      reason: 'forbidden',
      message:
        held.game_id === null
          ? 'This channel is already bound to somebody’s solo play.'
          : 'This channel is already bound to another Campaign.'
    }
  }

  const previous =
    gameId === null
      ? await bindingBy(db, 'solo', discordId)
      : await bindingBy(db, fromKith ? 'kith' : 'game', gameId)
  const releasePrevious =
    gameId === null
      ? db
          .prepare('delete from channel_bindings where game_id is null and bound_by = ?1')
          .bind(discordId)
      : db
          .prepare('delete from channel_bindings where game_id = ?1 and from_kith = ?2')
          .bind(gameId, fromKith)
  await db.batch([
    db.prepare('delete from channel_bindings where channel_id = ?1').bind(channelId),
    // One held by hand that is also Kith.town's goes back to being Kith.town's, for news.
    ...(gameId === null || fromKith
      ? []
      : [
          db
            .prepare(
              `update channel_bindings set from_kith = 1 where game_id = ?1 and from_kith = 0
               and channel_id = (select k.channel_id from kith_channels k join kith_links l
                 on l.game_id = k.game_id and l.kith_campaign_id = k.kith_campaign_id
                 where k.game_id = ?1)
               and not exists (select 1 from channel_bindings where game_id = ?1 and from_kith = 1)`
            )
            .bind(gameId)
        ]),
    releasePrevious,
    ...categoryHeld.map(other =>
      db.prepare('delete from channel_bindings where channel_id = ?1').bind(other.channel_id)
    ),
    db
      .prepare(
        `insert into channel_bindings
         (channel_id, game_id, bound_by, channel_name, bound_at, category_id, guild_id, from_kith)
         values (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)`
      )
      .bind(channelId, gameId, discordId, channelName, now, categoryId, guildId, fromKith)
  ])
  const bound = await bindingBy(db, 'channel', channelId)
  if (bound === null) throw new Error('channel binding vanished on insert')
  return {
    ok: true,
    binding: summaryOf(bound),
    previousChannelId:
      previous !== null && previous.channel_id !== channelId ? previous.channel_id : null
  }
}

/** Other Games' bindings that hold this category: binding here takes it from them. */
async function categoryHolders(
  db: SharedDb,
  categoryId: string | null,
  gameId: string | null
): Promise<BindingColumns[]> {
  if (categoryId === null || gameId === null) return []
  const { results } = await db
    .prepare(`${BINDING} where b.category_id = ?1 and b.game_id is not null and b.game_id != ?2`)
    .bind(categoryId, gameId)
    .all<BindingColumns>()
  return results
}

/**
 * Unbind whatever `channelId` holds: a Game's Mediator, a solo binding's own
 * binder, or anyone with Manage Channels there may. Nothing bound is
 * no failure: the reply says so.
 */
export async function unbindChannel(
  db: SharedDb,
  discordId: string,
  channelId: string,
  manageChannels?: boolean
): Promise<BotFailure | BotSuccess<UnbindChannelResult>> {
  const held = await bindingBy(db, 'channel', channelId)
  if (held === null) return { ok: true, unbound: null }
  if (!(await mayUnbind(db, discordId, held, manageChannels))) {
    return {
      ok: false,
      reason: 'forbidden',
      message:
        held.game_id === null
          ? 'Only the person who bound this channel, or someone with Manage Channels, can unbind it.'
          : 'Only the Campaign’s Mediator, or someone with Manage Channels, can unbind its channel.'
    }
  }
  await db.prepare('delete from channel_bindings where channel_id = ?1').bind(channelId).run()
  return { ok: true, unbound: summaryOf(held) }
}

type BindingView = {
  channelId: string
  channelName: string | null
  boundAt: number
}

/** A Game's binding, or the player's solo play's, as these calls answer it. */
async function bindingView(
  db: SharedDb,
  by: 'game' | 'solo',
  value: string
): Promise<BindingView | null> {
  const row = await bindingBy(db, by, value)
  return row === null
    ? null
    : { channelId: row.channel_id, channelName: row.channel_name, boundAt: row.bound_at }
}

export const gameBindingView = (db: SharedDb, gameId: string) => bindingView(db, 'game', gameId)
export const soloBindingView = (db: SharedDb, discordId: string) =>
  bindingView(db, 'solo', discordId)
