/**
 * Binding a Game to a channel picked on the site, with no command run: the
 * channels the caller may pick are the bot's to read, with its token
 * (`BOT_RELAY_PLACES_PATH`); without the bot, there are none.
 */

import type { BindableChannel, BotRelay, PlacesAnswer } from 'game-domain/botWire'
import { BOT_RELAY_PLACES_PATH } from 'game-domain/botWire'
import { relayUrl } from 'kithtown/bot/relay'
import { RoomRefusal } from '../../rooms/refusal'
import { bindChannel } from './channelBindings'
import type { SharedDb } from './db'
import type { Named } from './people'

/** How long the bot has to ask Discord about every server; a save pause counts on it (`DRAIN_MS`, `./personMove.ts`). */
const PLACES_WAIT_MS = 10_000

/**
 * The servers and text channels the caller may bind a Game to from the site
 * (`BOT_RELAY_PLACES_PATH`): where the bot is installed and the caller is a
 * member, the channels both can post in. Without the bot, none; `unanswered`
 * where the bot or Discord did not say, which is not the same.
 */
export async function bindablePlaces(
  bot: BotRelay | undefined,
  discordId: string
): Promise<PlacesAnswer> {
  // Somebody signed in without Discord is in no server.
  if (bot === undefined || discordId.startsWith('account:')) return { servers: [] }
  try {
    const res = await bot.fetch(relayUrl(BOT_RELAY_PLACES_PATH), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ discordId }),
      signal: AbortSignal.timeout(PLACES_WAIT_MS)
    })
    if (!res.ok) return { servers: [], unanswered: true }
    const answer = (await res.json()) as Partial<PlacesAnswer>
    return {
      servers: Array.isArray(answer.servers) ? answer.servers : [],
      ...(answer.unanswered === true ? { unanswered: true } : {})
    }
  } catch {
    return { servers: [], unanswered: true }
  }
}

/** The refusal when Discord did not say which channels are theirs to pick. */
export const DISCORD_DID_NOT_ANSWER =
  'Discord did not answer, so nothing was bound. Try again in a moment.'

/** The refusal when the picked channel is not one the bot says the caller may bind. */
export const NOT_YOURS_TO_BIND = 'You can no longer bind that channel. Pick another.'

/**
 * Bind a Game to a channel picked on the site, with no command run: only a
 * channel the bot says, now, they both can post in, and with the category and
 * server it sits in, as `/su bind` would.
 */
export async function bindPicked(
  db: SharedDb,
  bot: BotRelay | undefined,
  who: Named,
  args: { gameId: string; channelId: string }
): Promise<{ gameId: string; gameName: string }> {
  const { servers, unanswered } = await bindablePlaces(bot, who.discordId)
  let picked: { channel: BindableChannel; guildId: string } | null = null
  for (const server of servers) {
    const channel = server.channels.find(c => c.channelId === args.channelId)
    if (channel !== undefined) picked = { channel, guildId: server.guildId }
  }
  if (picked === null)
    throw new RoomRefusal(unanswered ? DISCORD_DID_NOT_ANSWER : NOT_YOURS_TO_BIND)
  const result = await bindChannel(db, who.person, {
    channelId: args.channelId,
    gameId: args.gameId,
    channelName: picked.channel.name,
    categoryId: picked.channel.categoryId,
    guildId: picked.guildId
  })
  if (!result.ok) throw new RoomRefusal(result.message ?? 'That channel could not be bound.')
  return { gameId: args.gameId, gameName: result.binding.gameName ?? '' }
}
