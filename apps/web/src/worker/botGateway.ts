/**
 * `BotGateway`: the Discord bot's way in, over a service binding
 * (`su-discord-bot`'s `SITE`). A binding reaches only this entrypoint, so no secret is presented and none
 * can leak; the bot still names the Discord user, and every answer is
 * resolved against that user's account and memberships.
 *
 * It answers from the shared database, in the wire bodies of
 * `game-domain/botWire`; `sheet` and `mine` read the rooms (`./botSheets.ts`).
 * When a room cannot answer it answers null, which the bot says as
 * unavailable. A sheet from the rooms carries its `vitals` (`unitVitals`).
 */

import { exports, WorkerEntrypoint } from 'cloudflare:workers'
import { botDenial, NO_GAMES } from 'game-domain/botDenials'
import type {
  BindChannelArgs,
  BindChannelResult,
  BotFailure,
  BotFeedbackArgs,
  BotFeedbackResult,
  BotOpName,
  BotSuccess,
  BotUsageArgs,
  BotUsageResult,
  GameSummary,
  GamesArgs,
  GamesResult,
  LiftStopArgs,
  LiftStopResult,
  LogRollArgs,
  LogRollResult,
  MeResult,
  ShowStopArgs,
  ShowStopResult,
  UnbindChannelArgs,
  UnbindChannelResult
} from 'game-domain/botWire'
import { CORE_MECHANIC_TABLE, isPostableRoll } from 'game-domain/botWire'
import type { SheetTable } from 'game-domain/entityKinds'
import { FEEDBACK_REFUSAL, FEEDBACK_THANKS } from 'game-domain/feedback'
import type { KithBinding } from 'kithtown/client'
import type { BotRooms } from './botSheets'
import { mine, sheet, shownName } from './botSheets'
import type { GameRoomStub } from './roomStubs'
import {
  bindChannel,
  bindingsIn,
  CHANNEL_NOT_FOUND,
  GAME_NOT_FOUND,
  unbindableGames,
  unbindChannel
} from './shared/channelBindings'
import type { SharedDb } from './shared/db'
import { acceptFeedback } from './shared/feedback'
import { gamesOf, membershipOf } from './shared/games'
import { discordPerson } from './shared/people'
import { bumpUsage, touchGuild } from './shared/signals'

type GatewayEnv = { SHARED?: SharedDb; KITH?: KithBinding }

type BotAnswer = BotFailure | BotSuccess<unknown>

async function me(
  db: SharedDb,
  rooms: BotRooms | undefined,
  discordId: string,
  kith: KithBinding | undefined
): Promise<BotFailure | BotSuccess<MeResult>> {
  const { account, person } = await discordPerson(db, discordId, kith)
  if (account === null) return botDenial('unlinked')
  return {
    ok: true,
    user: {
      userId: account.account_id,
      displayName: await shownName(rooms, person, account),
      avatarUrl: account.avatar_url
    },
    games: await gamesOf(db, person)
  }
}

async function games(
  db: SharedDb,
  args: GamesArgs,
  kith: KithBinding | undefined
): Promise<BotFailure | BotSuccess<GamesResult>> {
  const { account, person } = await discordPerson(db, String(args.discordId), kith)
  if (account === null) return botDenial('unlinked')
  if (args.channelId !== undefined) {
    const channelId = String(args.channelId)
    return {
      ok: true,
      games: await unbindableGames(db, person, channelId, manageChannelsOf(args))
    }
  }
  return { ok: true, games: await gamesOf(db, person) }
}

async function usage(db: SharedDb, args: BotUsageArgs): Promise<BotUsageResult> {
  const name = args.name.trim().slice(0, 64)
  if (name.length > 0) await bumpUsage(db, `bot:${name}`)
  const guildId = args.guildId?.trim() ?? ''
  if (guildId.length > 0) await touchGuild(db, guildId.slice(0, 32))
  return { ok: true }
}

async function feedback(db: SharedDb, args: BotFeedbackArgs): Promise<BotFeedbackResult> {
  const refusal = await acceptFeedback(db, {
    sender: `discord:${args.discordId}`,
    source: 'bot',
    kind: args.kind,
    text: args.text,
    page: null
  })
  return refusal === null
    ? { ok: true, accepted: true, message: FEEDBACK_THANKS }
    : { ok: true, accepted: false, message: FEEDBACK_REFUSAL[refusal] }
}

/**
 * The Game a `/su bind` option names among the account's own: the id the
 * autocomplete sends, or a name typed by hand (any case); null for neither.
 */
async function callerGame(db: SharedDb, person: string, raw: string): Promise<string | null> {
  const text = raw.trim()
  if ((await membershipOf(db, text, person)) !== null) return text
  const named = (await gamesOf(db, person)).find(
    game => game.name.trim().toLowerCase() === text.toLowerCase()
  )
  return named?.gameId ?? null
}

/** Whether the caller holds Manage Channels where they ran it; undefined outside a server. */
function manageChannelsOf(args: { manageChannels?: unknown }): boolean | undefined {
  return typeof args.manageChannels === 'boolean' ? args.manageChannels : undefined
}

async function bind(
  db: SharedDb,
  args: BindChannelArgs,
  kith: KithBinding | undefined
): Promise<BotFailure | BotSuccess<BindChannelResult>> {
  const { account, person } = await discordPerson(db, args.discordId, kith)
  if (account === null) return botDenial('unlinked')
  const channelId = args.channelId.trim()
  if (channelId.length === 0) return botDenial('not-found', CHANNEL_NOT_FOUND)
  let gameId: string | null = null
  if (args.game !== undefined && args.game.trim().length > 0) {
    gameId = await callerGame(db, person, args.game)
    if (gameId === null) return botDenial('not-found', GAME_NOT_FOUND)
  }
  return bindChannel(db, person, {
    channelId,
    gameId,
    channelName: args.channelName ?? null,
    manageChannels: manageChannelsOf(args),
    categoryId: snowflakeOf(args.categoryId),
    guildId: snowflakeOf(args.guildId)
  })
}

/** A Discord id as the wire sends it, or null for anything else. */
function snowflakeOf(raw: unknown): string | null {
  return typeof raw === 'string' && /^\d{1,25}$/.test(raw) ? raw : null
}

async function unbind(
  db: SharedDb,
  args: UnbindChannelArgs,
  kith: KithBinding | undefined
): Promise<BotFailure | BotSuccess<UnbindChannelResult>> {
  const { account, person } = await discordPerson(db, args.discordId, kith)
  if (account === null) return botDenial('unlinked')
  return unbindChannel(db, person, args.channelId.trim(), manageChannelsOf(args), args.game)
}

/** A Game room's acts (`GameRoom.act`), which the bot causes as a member: a roll logged, the Stop Sign. */
export type GameActs = (gameId: string) => Pick<GameRoomStub, 'act'>

/** The longest outcome a Discord roll's Feed line keeps. */
const ROLL_OUTCOME_MAX = 160

/**
 * A public `/su roll` in a Game's bound channel, on that Game's Feed: the same
 * row Play writes for a roll (`changeLog.appendChangeLog`), as the member who
 * rolled, so the room's own rule (members only) decides. In a channel Games share it is the one
 * the roller is in; in more than one, `pick` asks them which, and `game` answers. A channel bound to
 * nothing, to solo play, or to no Game the roller is in logs nothing.
 */
async function logRoll(
  db: SharedDb,
  rooms: BotRooms,
  log: GameActs,
  args: LogRollArgs,
  kith: KithBinding | undefined
): Promise<BotSuccess<LogRollResult>> {
  const none = { ok: true, logged: false } as const
  const { tableName, rolls } = args
  if (typeof tableName !== 'string' || !Array.isArray(rolls) || !isPostableRoll(tableName, rolls)) {
    return none
  }
  const here = (await bindingsIn(db, 'channel', String(args.channelId))).map(one => one.game_id)
  if (here.every(id => id === null)) return none
  const { account, person } = await discordPerson(db, String(args.discordId), kith)
  const theirs = (await gamesOf(db, person)).filter(
    one => here.includes(one.gameId) && (args.game === undefined || args.game === one.gameId)
  )
  const [game, another] = theirs
  if (game === undefined) return none
  if (another !== undefined) return { ...none, pick: theirs }
  const { gameId } = game
  const name = await shownName(rooms, person, account)
  const outcome = typeof args.outcome === 'string' ? args.outcome.slice(0, ROLL_OUTCOME_MAX) : ''
  const description = [name, tableName, rolls.join(', '), ...(outcome ? [outcome] : [])].join(' · ')
  const answer = await log(gameId).act(person, 'changeLog.appendChangeLog', {
    entries: [
      {
        entityType: 'game',
        field: 'roll',
        after: {
          description,
          result: {
            kind: tableName === CORE_MECHANIC_TABLE ? 'core' : 'table',
            roll: rolls[0] ?? null,
            outcome
          }
        },
        source: 'discord',
        ts: Date.now()
      }
    ]
  })
  return { ok: true, logged: answer.ok }
}

/**
 * The Games these channels are bound to: those of the one it was typed in, then of what that
 * sits in, a thread's channel or a channel's category, all of which is the
 * Game's (ADR-068 §6). Empty when none is, or only to solo play.
 */
async function gamesOfChannels(db: SharedDb, channelIds: unknown): Promise<string[]> {
  for (const id of Array.isArray(channelIds) ? channelIds.slice(0, 2) : []) {
    for (const by of ['channel', 'category'] as const) {
      const gameIds = (await bindingsIn(db, by, String(id))).flatMap(one => one.game_id ?? [])
      if (gameIds.length > 0) return gameIds
    }
  }
  return []
}

/**
 * `/su stop-sign`: the act the site's own button makes, as the caller, so the
 * room's rules hold: it tells the screens, Kith.town and Discord, and names
 * whoever showed it to the Mediator alone. Without a Game to be sure of, it
 * asks: a Game is never paused by a guess.
 */
async function showStop(
  db: SharedDb,
  acts: GameActs,
  args: ShowStopArgs,
  kith: KithBinding | undefined
): Promise<BotFailure | BotSuccess<ShowStopResult>> {
  const { account, person } = await discordPerson(db, String(args.discordId), kith)
  if (account === null) return botDenial('unlinked')
  const theirs = await gamesOf(db, person)
  let game: GameSummary | undefined
  if (typeof args.game === 'string' && args.game.trim().length > 0) {
    const text = args.game.trim()
    const named = theirs.filter(one => one.name.trim().toLowerCase() === text.toLowerCase())
    game = theirs.find(one => one.gameId === text) ?? named[0]
    if (game?.gameId !== text && named.length > 1) return { ok: true, stop: 'pick', games: named }
    if (game === undefined) return botDenial('not-found', GAME_NOT_FOUND)
  } else {
    const here = await gamesOfChannels(db, args.channelIds)
    const inHere = theirs.filter(one => here.includes(one.gameId))
    if (inHere.length > 1) return { ok: true, stop: 'pick', games: inHere }
    game = inHere[0]
    if (game === undefined) {
      if (theirs.length === 0) return botDenial('not-found', NO_GAMES)
      if (theirs.length > 1 || here.length > 0 || args.inThread === true)
        return { ok: true, stop: 'pick', games: theirs }
      game = theirs[0] as GameSummary
    }
  }
  const room = acts(game.gameId)
  const shown = await room.act(person, 'safety.showStop', undefined)
  if (!shown.ok) return botDenial('forbidden', shown.refusal)
  // It is up now, whatever this read comes to.
  const read = await room.act(person, 'safety.stopSign', undefined).catch(() => null)
  const sign = read?.ok ? read.value : null
  return {
    ok: true,
    stop: 'up',
    game,
    shownAt: sign?.stop?.shownAt ?? null,
    mayLift: sign?.mayLift ?? false
  }
}

/** Its "Resume play": the pause they saw, never a newer one somebody else has shown since. */
async function liftStop(
  db: SharedDb,
  acts: GameActs,
  args: LiftStopArgs,
  kith: KithBinding | undefined
): Promise<BotFailure | BotSuccess<LiftStopResult>> {
  const { account, person } = await discordPerson(db, String(args.discordId), kith)
  if (account === null) return botDenial('unlinked')
  const gameId = String(args.gameId)
  if ((await membershipOf(db, gameId, person)) === null) {
    return botDenial('not-found', GAME_NOT_FOUND)
  }
  const shownAt = Number(args.shownAt)
  const lifted = await acts(gameId).act(person, 'safety.liftStop', { shownAt })
  if (!lifted.ok) return botDenial('forbidden', lifted.refusal)
  return { ok: true, stop: lifted.value.length > 0 ? 'down' : 'over' }
}

/** One op's answer, or null when the site cannot answer it (no database, or a room that fails). */
export async function answerBot(
  db: SharedDb | undefined,
  op: BotOpName,
  args: Record<string, unknown>,
  rooms?: BotRooms,
  acts?: GameActs,
  kith?: KithBinding
): Promise<BotAnswer | null> {
  if (!db) return null
  switch (op) {
    case 'me':
      return me(db, rooms, String(args.discordId), kith)
    case 'games':
      return games(db, args as GamesArgs, kith)
    case 'usage':
      return usage(db, args as BotUsageArgs)
    case 'feedback':
      return feedback(db, args as BotFeedbackArgs)
    case 'bindChannel':
      return bind(db, args as BindChannelArgs, kith)
    case 'unbindChannel':
      return unbind(db, args as UnbindChannelArgs, kith)
    case 'logRoll':
      return rooms && acts
        ? fromRooms(() => logRoll(db, rooms, acts, args as unknown as LogRollArgs, kith))
        : null
    case 'showStop':
      return acts ? fromRooms(() => showStop(db, acts, args as ShowStopArgs, kith)) : null
    case 'liftStop':
      return acts ? fromRooms(() => liftStop(db, acts, args as LiftStopArgs, kith)) : null
    case 'mine':
      return rooms ? fromRooms(() => mine(db, rooms, String(args.discordId), kith)) : null
    case 'sheet':
      return rooms
        ? fromRooms(() =>
            sheet(
              db,
              rooms,
              args as { discordId: string; table: SheetTable; entityId: string },
              kith
            )
          )
        : null
  }
}

/**
 * A room read, or null when a room cannot answer it (a room from before it
 * held units, or one that throws), which the bot says as unavailable.
 */
async function fromRooms(read: () => Promise<BotAnswer>): Promise<BotAnswer | null> {
  try {
    return await read()
  } catch {
    return null
  }
}

/** The rooms, as this Worker exports them (`cloudflare.config.ts` `exports`). */
function workerRooms(): BotRooms {
  const named = exports as unknown as Record<
    'AccountRoom' | 'GameRoom',
    { getByName(name: string): unknown }
  >
  return {
    account: person => named.AccountRoom.getByName(person) as ReturnType<BotRooms['account']>,
    game: gameId => named.GameRoom.getByName(gameId) as ReturnType<BotRooms['game']>
  }
}

/** @public Loaded by workerd: the bot's binding names it as its `entrypoint`. */
export class BotGateway extends WorkerEntrypoint<GatewayEnv> {
  async answer(op: BotOpName, args: Record<string, unknown>): Promise<BotAnswer | null> {
    const rooms = workerRooms()
    return answerBot(
      this.env.SHARED,
      op,
      args,
      rooms,
      gameId => rooms.game(gameId) as unknown as ReturnType<GameActs>,
      this.env.KITH
    )
  }
}
