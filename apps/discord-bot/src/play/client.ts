import type {
  BindChannelArgs,
  BotFeedbackArgs,
  BotOpName,
  BotUsageArgs,
  GamesArgs,
  LiftStopArgs,
  LogRollArgs,
  ShowStopArgs,
  UnbindChannelArgs
} from 'game-domain/botWire'
import { PRODUCT } from 'game-domain/product'
import { reportError } from '../reportError'
import type {
  BindChannelResult,
  BotFeedbackResult,
  BotUsageResult,
  DenialReason,
  GamesResult,
  LiftStopResult,
  LogRollResult,
  MeResult,
  MineResult,
  SheetResult,
  SheetTable,
  ShowStopResult,
  SiteResult,
  UnbindChannelResult
} from './types'

/**
 * The bot's client for the app: the site Worker's `BotGateway`, over the
 * `SITE` service binding (ADR-030).
 *
 * ## Degrading
 *
 * There is always a client. When the site cannot answer — down, failing, or
 * not bound at all — every call answers `unavailable`, distinct from
 * `denied`, so an outage never reads as a permissions problem. Roll and
 * lookup never wait on it: they behave the same whether or not the app
 * answers, because the reference bot is the thing people already use.
 */

/**
 * Autocomplete gets a deadline. Discord gives an autocomplete interaction
 * **3 seconds** and it cannot be deferred — miss it and `respond()` throws
 * `Unknown interaction`, once per keystroke, which is far worse than an empty
 * list. So these calls give up early and the picker simply shows nothing.
 */
const AUTOCOMPLETE_TIMEOUT_MS = 2_000

export type SiteClient = {
  me(discordId: string): Promise<SiteResult<MeResult>>
  games(discordId: string): Promise<SiteResult<GamesResult>>
  /** What `/su sheet` autocompletes to, under the 3s autocomplete deadline. */
  mineForAutocomplete(discordId: string): Promise<SiteResult<MineResult>>
  /** One sheet by row id or app id: yours, a crewmate's, or a published one. */
  sheet(discordId: string, table: SheetTable, entityId: string): Promise<SiteResult<SheetResult>>
  /** What `/su bind` autocompletes to (your Games), under the 3s autocomplete deadline. */
  gamesForAutocomplete(discordId: string): Promise<SiteResult<GamesResult>>
  /** What `/su unbind` autocompletes to: the Games in that channel the caller may unbind. */
  unbindableForAutocomplete(
    discordId: string,
    channelId: string,
    manageChannels: boolean | null
  ): Promise<SiteResult<GamesResult>>
  /**
   * `/su bind`: bind `channelId` (named `channelName`, kept so Play can show
   * it) to a Game (`game`: its id, or a name typed by hand) or, with `game`
   * null, to the caller's solo play.
   */
  bindChannel(
    discordId: string,
    channelId: string,
    game: string | null,
    channelName?: string | null,
    manageChannels?: boolean | null,
    /** Where the channel sits: its category and server (ADR-068 §6). */
    place?: { categoryId: string | null; guildId: string | null }
  ): Promise<SiteResult<BindChannelResult>>
  /** `/su unbind`: release a Game from `channelId`; `game` says which, where it has more than one. */
  unbindChannel(
    discordId: string,
    channelId: string,
    manageChannels?: boolean | null,
    game?: string | null
  ): Promise<SiteResult<UnbindChannelResult>>
  /** One answered command for the weekly tallies (ADR-057): its name and server, never who. */
  usage(name: string, guildId: string | null): Promise<SiteResult<BotUsageResult>>
  /** A public roll answered in `channelId`: onto its Game's Feed where the channel is bound to one. */
  logRoll(args: LogRollArgs): Promise<SiteResult<LogRollResult>>
  /** `/su stop-sign`: show the Stop Sign in a Game the caller is in. */
  showStop(args: ShowStopArgs): Promise<SiteResult<ShowStopResult>>
  /** Its "Resume play". */
  liftStop(args: LiftStopArgs): Promise<SiteResult<LiftStopResult>>
  /** `/su feedback`: hand a note on to be emailed. */
  feedback(
    discordId: string,
    kind: BotFeedbackArgs['kind'],
    text: string
  ): Promise<SiteResult<BotFeedbackResult>>
}

/**
 * The site Worker's `BotGateway`, over the `SITE` service binding: the wire
 * bodies of `game-domain/botWire`, or null where it cannot answer.
 */
export type SiteGateway = {
  answer(op: BotOpName, args: Record<string, unknown>): Promise<unknown>
}

const DENIAL_REASONS: readonly string[] = ['unlinked', 'not-found', 'forbidden']

function isDenial(value: unknown): value is { reason: DenialReason; message?: string } {
  const reason = (value as { reason?: unknown } | null)?.reason
  return typeof reason === 'string' && DENIAL_REASONS.includes(reason)
}

/**
 * Interpret one gateway answer.
 *
 * Exported for tests: this is where a wire payload becomes a typed result, so
 * it is where a malformed or unexpected body has to be handled rather than
 * assumed away.
 */
export function interpret<T>(body: unknown): SiteResult<T> {
  if ((body as { ok?: unknown } | null)?.ok === true) {
    return { kind: 'ok', value: body as T }
  }
  if (isDenial(body)) {
    return {
      kind: 'denied',
      reason: body.reason,
      message: body.message ?? 'That is not available to you.'
    }
  }
  return { kind: 'unavailable', message: `${PRODUCT.wordmark} returned an unexpected response.` }
}

const UNCONFIGURED: SiteResult<never> = {
  kind: 'unavailable',
  message: `${PRODUCT.wordmark} is not configured for this bot.`
}

/**
 * The client, over the site Worker's `BotGateway`. Without the binding it
 * answers every call `unavailable`, the same Degraded path an outage takes;
 * `/health` fails while that is so, so a deploy cannot sit in this state
 * unnoticed.
 */
export function createSiteClient(gateway: SiteGateway | undefined): SiteClient {
  async function call<T>(
    op: BotOpName,
    payload: Record<string, unknown>,
    forAutocomplete = false
  ): Promise<SiteResult<T>> {
    if (!gateway) return UNCONFIGURED
    try {
      const asked = gateway.answer(op, payload)
      const answered = forAutocomplete
        ? await Promise.race([
            asked,
            new Promise<null>(done => setTimeout(() => done(null), AUTOCOMPLETE_TIMEOUT_MS))
          ])
        : await asked
      if (answered !== null) return interpret<T>(answered)
    } catch (error) {
      reportError(error, { where: 'site.gateway', op })
    }
    return { kind: 'unavailable', message: `${PRODUCT.wordmark} could not be reached.` }
  }

  return {
    me: discordId => call('me', { discordId }),
    games: discordId => call('games', { discordId }),
    mineForAutocomplete: discordId => call('mine', { discordId }, true),
    sheet: (discordId, table, entityId) => call('sheet', { discordId, table, entityId }),
    gamesForAutocomplete: discordId => call('games', { discordId }, true),
    unbindableForAutocomplete: (discordId, channelId, manageChannels) => {
      const args: GamesArgs = {
        discordId,
        channelId,
        ...(manageChannels === null ? {} : { manageChannels })
      }
      return call('games', args, true)
    },
    bindChannel: (discordId, channelId, game, channelName, manageChannels, place) => {
      const args: BindChannelArgs = {
        discordId,
        channelId,
        ...(channelName ? { channelName } : {}),
        ...(game === null ? {} : { game }),
        ...(typeof manageChannels === 'boolean' ? { manageChannels } : {}),
        ...(place?.categoryId ? { categoryId: place.categoryId } : {}),
        ...(place?.guildId ? { guildId: place.guildId } : {})
      }
      return call('bindChannel', args)
    },
    unbindChannel: (discordId, channelId, manageChannels, game) => {
      const args: UnbindChannelArgs = {
        discordId,
        channelId,
        ...(typeof manageChannels === 'boolean' ? { manageChannels } : {}),
        ...(game ? { game } : {})
      }
      return call('unbindChannel', args)
    },
    usage: (name, guildId) => {
      const args: BotUsageArgs = { name, ...(guildId === null ? {} : { guildId }) }
      return call('usage', args)
    },
    logRoll: args => call('logRoll', args),
    showStop: args => call('showStop', args),
    liftStop: args => call('liftStop', args),
    feedback: (discordId, kind, text) => {
      const args: BotFeedbackArgs = { discordId, kind, text }
      return call('feedback', args)
    }
  }
}
