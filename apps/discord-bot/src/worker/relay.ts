/**
 * The relay: the site Worker asking the bot to post into a bound channel, over
 * its `BOT` service binding. The kit's relay (`kithtown/bot/relay`) carries
 * the posts every game's bot shares, set in this bot's containers: a Stop Sign
 * (`stopSignContainer`), the Mediator's alert to the table
 * (`tableAlertContainer`) and the table's events (`tableEventsContainer`).
 * This game adds a Play roll (`channelBindings.postRoll`, wire shapes in
 * `game-domain/botWire`) and one read with the token: the places a person may
 * bind.
 *
 * The bot is the one place holding both the bot token and the roll card, so
 * the site sends the roll and the bot renders it with `buildPostedRollMessage`:
 * the message in the channel is exactly the card `/su roll` posts, with its
 * `↻ Roll again` (only the roller's) and `See table` buttons. It is posted as
 * a NEW message with the bot token, since there is no interaction to answer.
 *
 * Reached only over the site's service binding (`Relay`, its `BOT`), never
 * from the internet, so it presents no secret.
 *
 * Every failure answers with a sentence fit for the roller, because Play shows
 * it in the Feed: posting is never allowed to fail silently.
 */

import { WorkerEntrypoint } from 'cloudflare:workers'
import type { PostRollRelayRequest } from 'game-domain/botWire'
import {
  BOT_RELAY_PLACES_PATH,
  BOT_RELAY_POST_ROLL_PATH,
  isPostableRoll
} from 'game-domain/botWire'
import type { RelayDesign, RelayMessage, RelayRoute } from 'kithtown/bot/relay'
import { createRelay, isChannelId, relayAnswer } from 'kithtown/bot/relay'
import { buildPostedRollMessage } from '../commands/roll'
import { v2Reply } from '../container'
import { encodeRollResult } from '../customId'
import { reportError } from '../reportError'
import { stopSignContainer } from '../stopSignContainer'
import { tableAlertContainer } from '../tableAlertContainer'
import { tableEventsContainer } from '../tableEventsContainer'
import type { MessagePayload } from '../wire'
import type { Env } from './env'
import { handlePlaces } from './places'

/** A built message as the relay posts it: only the keys Discord reads (`toWire` adds the rest). */
function relayMessage(payload: MessagePayload): RelayMessage {
  return {
    ...(typeof payload.content === 'string' ? { content: payload.content } : {}),
    ...(payload.components !== undefined ? { components: payload.components } : {}),
    ...(payload.flags !== undefined ? { flags: payload.flags } : {})
  }
}

/** This bot's design for the kit's posts: its own containers. */
const design: RelayDesign = {
  stop: () => v2Reply(stopSignContainer()),
  alert: ({ message }) => v2Reply(tableAlertContainer(message)),
  events: ({ lines }) => v2Reply(tableEventsContainer(lines))
}

/** A request body is a roll the card can replay, or null. */
function parseRequest(body: unknown): PostRollRelayRequest | null {
  const raw = body as Partial<PostRollRelayRequest> | null
  if (raw === null || typeof raw !== 'object') return null
  const { channelId, tableName, rolls, roller, ownerDiscordId, label } = raw
  if (!isChannelId(channelId)) return null
  // `|` separates the parts of a roll result (`encodeRollResult`).
  if (typeof tableName !== 'string' || tableName.includes('|')) return null
  if (!Array.isArray(rolls) || !isPostableRoll(tableName, rolls)) return null
  return {
    channelId,
    tableName,
    rolls,
    ...(typeof roller === 'string' && roller.length > 0 ? { roller } : {}),
    ...(typeof ownerDiscordId === 'string' && ownerDiscordId.length > 0 ? { ownerDiscordId } : {}),
    ...(typeof label === 'string' && label.trim().length > 0 ? { label } : {})
  }
}

/** `POST BOT_RELAY_POST_ROLL_PATH`: the roll card, posted. */
const postRoll: RelayRoute = async (body, post) => {
  const parsed = parseRequest(body)
  if (parsed === null) {
    return relayAnswer({ ok: false, status: null, message: 'That roll cannot be posted.' }, 400)
  }
  const message = buildPostedRollMessage(
    encodeRollResult(parsed.tableName, parsed.rolls),
    parsed.roller,
    parsed.ownerDiscordId,
    parsed.label
  )
  if ('error' in message) {
    return relayAnswer({ ok: false, status: null, message: message.error }, 422)
  }
  return relayAnswer(await post(parsed.channelId, relayMessage(message)))
}

/**
 * Staging's one way out (`DISCORD_WEBHOOK_URL`): whatever channel a post names, it lands in the
 * Staging channel. Unset in production, which posts with the bot token.
 */
const stagingWebhook = (env: Env) =>
  env.DISCORD_WEBHOOK_URL
    ? { webhook: { url: env.DISCORD_WEBHOOK_URL, name: 'SalvageUnion.io staging' } }
    : {}

/** @public The site's way to post (its `BOT` service binding names it as its `entrypoint`). */
export class Relay extends WorkerEntrypoint<Env> {
  override fetch(request: Request): Promise<Response> {
    const { pathname } = new URL(request.url)
    if (request.method === 'POST' && pathname === BOT_RELAY_PLACES_PATH)
      return handlePlaces(request, this.env)
    return createRelay({
      token: this.env.DISCORD_TOKEN,
      ...stagingWebhook(this.env),
      design,
      routes: { [BOT_RELAY_POST_ROLL_PATH]: postRoll },
      onError: error => reportError(error, { fn: 'Relay' })
    })(request)
  }
}
