/**
 * Discord channel bindings in the shared database. A Game may have two
 * channels: the one its Mediator binds (`/su bind`, or its page), where the
 * dice rolled on its sheets post and nowhere else, and the one Kith.town gives
 * it (`from_kith`, `./kithGames.ts`), for schedules and news. Its news posts
 * to Kith.town's, else to the Mediator's (`./stopSign.ts`). A binding may also
 * name no Game, one account's solo play from when that had one. Games may
 * share a channel (Jrvs, 2026-12-31), and a category; solo play shares its with
 * nobody. The table's keys hold the rest: a channel has a Game once, a Game has
 * one of each kind, an account's solo play one.
 *
 * A Game's channel is its Mediator's to bind (`mayBindChannel`), and theirs
 * alone: Discord's Manage Channels is neither needed for it nor a way to bind
 * or take one. Solo play has no Mediator, so in a server its binding takes
 * Manage Channels in the channel (the bot reads it off the interaction and
 * sends it as `manageChannels`); in a DM, where it is absent, nobody needs it.
 *
 * A Game's binding also keeps the Discord category its channel sits in and its
 * server (ADR-068 §6).
 *
 * Binding again moves the binding: the Game's (or the account's) old channel of that kind
 * is released, and a Game joins whichever others the new one has. A channel
 * somebody's solo play holds is taken only by whoever bound it, or anyone with
 * Manage Channels there. A Game is unbound by its Mediator, or by a server's
 * moderator: they can stop rolls posting to their channel, never point a Game's
 * rolls anywhere.
 */

import type {
  BindChannelResult,
  BotFailure,
  BotSuccess,
  ChannelBindingSummary,
  GameSummary,
  UnbindChannelResult
} from 'game-domain/botWire'
import { BIND_NEEDS_MANAGE_CHANNELS } from 'game-domain/botWire'
import { mayBindChannel } from 'game-domain/games/discord'
import type { SharedDb } from './db'
import { membershipOf } from './games'

/** The refusal when the caller names a Game they are not in, or none exists. */
export const GAME_NOT_FOUND = 'That Campaign could not be found, or you are not in it.'

/** The refusal when `/su unbind` names a Game that isn't bound there, or isn't theirs to unbind. */
const NOT_BOUND_HERE = 'That Campaign isn’t bound to this channel, or isn’t yours to unbind.'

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
 * account whose solo play it is, or, one of maybe several, its channel or a
 * Game's category.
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

/** The binding a Game or an account's solo play (by Discord id) holds; null when none. */
export function bindingBy(
  db: SharedDb,
  by: 'game' | 'kith' | 'solo',
  value: string
): Promise<BindingColumns | null> {
  return db.prepare(`${BINDING} where ${BINDING_BY[by]}`).bind(value).first<BindingColumns>()
}

/** Every binding a channel or a category holds, by its Game's name. */
export async function bindingsIn(
  db: SharedDb,
  by: 'channel' | 'category',
  value: string
): Promise<BindingColumns[]> {
  const { results } = await db
    .prepare(`${BINDING} where ${BINDING_BY[by]} order by g.name, b.game_id`)
    .bind(value)
    .all<BindingColumns>()
  return results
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

  const held = await bindingsIn(db, 'channel', channelId)
  const same = held.find(one =>
    gameId === null
      ? one.game_id === null && one.bound_by === discordId
      : one.game_id === gameId && one.from_kith === fromKith
  )
  if (same !== undefined) {
    await db
      .prepare(
        `update channel_bindings set channel_name = coalesce(?1, channel_name),
         category_id = ?2, guild_id = coalesce(?3, guild_id) where channel_id = ?4 and game_id is ?5`
      )
      .bind(channelName, categoryId, guildId, channelId, gameId)
      .run()
    return {
      ok: true,
      binding: summaryOf({ ...same, channel_name: channelName ?? same.channel_name }),
      previousChannelId: null
    }
  }
  // Solo play shares with nobody: a Game takes its channel, and it takes a Game's.
  for (const other of held) {
    if (gameId !== null && other.game_id !== null) continue
    if (await mayTake(db, discordId, other, manageChannels)) continue
    return {
      ok: false,
      reason: 'forbidden',
      message:
        other.game_id === null
          ? 'This channel is already bound to somebody’s solo play.'
          : 'This channel is already bound to a Campaign.'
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
    gameId === null
      ? db.prepare('delete from channel_bindings where channel_id = ?1').bind(channelId)
      : db
          .prepare(
            'delete from channel_bindings where channel_id = ?1 and (game_id is null or game_id = ?2)'
          )
          .bind(channelId, gameId),
    // One held by hand that is also Kith.town's goes back to being Kith.town's, for news.
    ...(gameId === null || fromKith
      ? []
      : [
          db
            .prepare(
              `update channel_bindings set from_kith = 1 where game_id = ?1 and from_kith = 0
               and channel_id = (select channel_id from kith_campaigns
                 where id = ?1 and kith_campaign_id is not null)
               and not exists (select 1 from channel_bindings where game_id = ?1 and from_kith = 1)`
            )
            .bind(gameId)
        ]),
    releasePrevious,
    db
      .prepare(
        `insert into channel_bindings
         (channel_id, game_id, bound_by, channel_name, bound_at, category_id, guild_id, from_kith)
         values (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)`
      )
      .bind(channelId, gameId, discordId, channelName, now, categoryId, guildId, fromKith)
  ])
  const bound = (await bindingsIn(db, 'channel', channelId)).find(one => one.game_id === gameId)
  if (bound === undefined) throw new Error('channel binding vanished on insert')
  return {
    ok: true,
    binding: summaryOf(bound),
    previousChannelId:
      previous !== null && previous.channel_id !== channelId ? previous.channel_id : null
  }
}

/** What a channel holds, what of it is the caller's own, and what they may unbind. */
async function unbindableIn(
  db: SharedDb,
  discordId: string,
  channelId: string,
  manageChannels: boolean | undefined
) {
  const held = await bindingsIn(db, 'channel', channelId)
  const own: BindingColumns[] = []
  for (const one of held) if (await mayTake(db, discordId, one, undefined)) own.push(one)
  return { held, own, may: manageChannels === true ? held : own }
}

/** The Games in a channel the caller may unbind, for `/su unbind` to offer. */
export async function unbindableGames(
  db: SharedDb,
  discordId: string,
  channelId: string,
  manageChannels?: boolean
): Promise<GameSummary[]> {
  const { own, may } = await unbindableIn(db, discordId, channelId, manageChannels)
  return may.flatMap(one =>
    one.game_id === null
      ? []
      : [
          {
            gameId: one.game_id,
            name: one.game_name ?? 'A Campaign with no name',
            mediator: own.includes(one)
          }
        ]
  )
}

/**
 * Unbind one Game from `channelId`, or the solo play there: `game` names which
 * by its id or its name. With none named it is the caller's own there, or for
 * someone with Manage Channels who has none, whichever there is; where that is
 * more than one, it asks. Nothing bound is no failure: the reply says so.
 */
export async function unbindChannel(
  db: SharedDb,
  discordId: string,
  channelId: string,
  manageChannels?: boolean,
  game?: string
): Promise<BotFailure | BotSuccess<UnbindChannelResult>> {
  const { held, own, may } = await unbindableIn(db, discordId, channelId, manageChannels)
  const [first] = held
  if (first === undefined) return { ok: true, unbound: null }
  if (may.length === 0) {
    return {
      ok: false,
      reason: 'forbidden',
      message:
        first.game_id === null
          ? 'Only the person who bound this channel, or someone with Manage Channels, can unbind it.'
          : 'Only the Campaign’s Mediator, or someone with Manage Channels, can unbind its channel.'
    }
  }
  const text = game?.trim() ?? ''
  const named = may.filter(one => one.game_id === text)
  const typed = may.filter(one => one.game_name?.trim().toLowerCase() === text.toLowerCase())
  const picked = text === '' ? (own.length > 0 ? own : may) : named.length > 0 ? named : typed
  const [one, another] = picked
  if (one === undefined) return { ok: false, reason: 'not-found', message: NOT_BOUND_HERE }
  if (another !== undefined) {
    const names = picked.map(each => each.game_name ?? 'a Campaign with no name').join(', ')
    return {
      ok: false,
      reason: 'not-found',
      message: `Which Campaign? This channel has ${names}. Run \`/su unbind\` again and pick one under \`game\`.`
    }
  }
  await db
    .prepare('delete from channel_bindings where channel_id = ?1 and game_id is ?2')
    .bind(channelId, one.game_id)
    .run()
  return { ok: true, unbound: summaryOf(one) }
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
