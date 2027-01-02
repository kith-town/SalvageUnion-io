/**
 * The Games' calls a page makes outside a room's socket (ADR-064 §5): its
 * list of Games, starting, joining and ending one, its roster and invite, who
 * holds what, where a unit is, a move between rooms, and Discord's channels.
 * Each keeps its name, arguments and answer, so a client
 * caller swaps `useQuery` for `useRoomQuery` and nothing else
 * (`../../replica/roomCalls.ts`).
 *
 * `POST /__rooms/call` `{name, args}` answers `{ok: true, value}` or
 * `{ok: false, refusal}` for a refusal worded for the player; a defect is a
 * 500 without its message. The session cookie names the player, as
 * the rooms do; signed out, only an invite's preview and the template
 * list answer.
 *
 * A Game room decides every rule; this file finds the rooms a call needs
 * (the shared database's `gamesOf`) and asks them. After
 * a call that changes a Game's roster or invite it has the room write its
 * shared rows again before answering, so the next list reads them.
 */

import type { BotRelay, PostRollRelayRequest } from 'game-domain/botWire'
import { BOT_RELAY_POST_ROLL_PATH, isPostableRoll, ROLL_LABEL_MAX } from 'game-domain/botWire'
import type { EntityKind } from 'game-domain/entityKinds'
import type { PostRollResult } from 'game-domain/games/discord'
import { mayBindChannel } from 'game-domain/games/discord'
import { pilotLabelOf } from 'game-domain/pilotLabel'
import type { GamePlan } from 'game-domain/schemas/gamePlan'
import { relayClient } from 'kithtown/bot/relay'
import type { KithBinding } from 'kithtown/client'
import { CampaignRefusal } from 'kithtown/kith/worker'
import type { GameRead, Profile } from '../../rooms/game/roster'
import { gameDescription, gameName } from '../../rooms/game/roster'
import { templateList } from '../../rooms/game/template'
import type { HomeAddress, UnitHome } from '../../rooms/handoff'
import { handOff } from '../../rooms/handoff'
import { RoomRefusal } from '../../rooms/refusal'
import { reportError } from '../errorReports'
import type { GameRoomStub } from '../roomStubs'
import { ABSENCE_CALLS, rolledFor } from './absences'
import { profileOf, shownProfile } from './accounts'
import { gameBindingView, soloBindingView } from './channelBindings'
import type { SharedDb } from './db'
import { CALL_ARGS } from './gameCallArgs'
import { gamesOf, memberAccountNames, membershipOf } from './games'
import * as kithAway from './kithAway'
import { KITH_CALLS } from './kithCalls'
import { endGame, kithOf, started } from './kithGames'
import { later } from './later'
import type { Named } from './people'
import { bindablePlaces, bindPicked } from './pickedChannel'
import { keepRoll } from './rollLog'
import { nameWhereShared } from './sharedChannel'
import { act, findUnit, homeOf } from './unitHomes'

/** A player's account room, as these calls use it. */
type AccountStub = UnitHome & {
  unit(actor: string, unitId: string): Promise<{ id: string; kind: EntityKind } | null>
  profile(actor: string): Promise<Profile | null>
  joinedGame(gameId: string): Promise<void>
  leftGame(gameId: string): Promise<void>
  gamesChanged(): Promise<void>
}

/** Everything a call reaches: the shared database, the rooms, the bot, a fresh id. */
export type CallDeps = {
  db: SharedDb
  game(gameId: string): GameRoomStub
  account(person: string): AccountStub
  /** The bot's relay (`cloudflare.config.ts` `BOT`); unbound, a roll is not posted. */
  bot: BotRelay | undefined
  /** Kith's gateway (`cloudflare.config.ts` `KITH`, ADR-070); unbound, a Game plays on without Kith. */
  kith?: KithBinding | undefined
  newId(): string
  /** The request's `waitUntil`: work that outlives the answer (a seat on Kith). */
  waitUntil?: (work: Promise<unknown>) => void
}

/** `person` is who the rooms name them as; `discordId`, who Discord and Kith.town do (`./people.ts`). */
export type Caller = Named & { accountId: string }
type Call = (who: Caller, args: never, deps: CallDeps) => Promise<unknown>

/** A Game as `games.listMine` and `games.get` answered it. */
function gameView(read: GameRead) {
  const { gameId, templateOrigin, primaryCrawlerId: _primary, ...rest } = read
  return { _id: gameId, ...(templateOrigin === null ? {} : { templateOrigin }), ...rest }
}

/** A start tried again that had made the Game after all, from another choice. */
export const STARTED_ALREADY =
  'That campaign was started here a moment ago, from another choice. It’s with your Campaigns.'

/**
 * A new Game, its Mediator the player, from `template` (or none), on the Kith.town campaign they picked if any.
 * None starts without Kith.town (kith.md §12): the page asks `kith.start` first, and this again, so
 * no page can go round it. Kith.town notes a pick before the Game is made, so one it won't take
 * makes nothing; the two are linked after the answer (`setUpAfter`), or by its own hourly look.
 */
function newGame(
  who: Caller,
  { campaignId, template }: { campaignId: string | undefined; template: string | undefined },
  deps: CallDeps,
  create: (room: GameRoomStub, profile: Profile) => Promise<string | null>
): Promise<string> {
  const about = { id: deps.newId(), picked: campaignId }
  const made = kithOf(deps).startWith(who, about, async gameId => {
    const profile = await profileOf(deps, who)
    const from = await started(deps, who.person, gameId, () => create(deps.game(gameId), profile))
    // Tried again (`startWith`), and the first try had made it after all, another way: it still
    // gets its Kith side. A room from before it said so answers undefined.
    if (!campaignId || from === undefined || from === (template ?? null)) return gameId
    const answer = { ok: true, value: gameId }
    await setUpAfter(deps, who, { name: 'games.create', args: { campaignId }, answer })
    throw new RoomRefusal(STARTED_ALREADY)
  })
  // Finished though the page closes: Kith may have noted the pick by then.
  if (campaignId) deps.waitUntil?.(made.catch(() => null))
  return made
}

/** The calls that make a Game here. */
const NEW_GAME = new Set(['games.create', 'templates.createGame'])

/**
 * After a Games call's answer (`serveGameCall`): a Game it made gets its Kith.town campaign,
 * finished after the answer where the Worker can (`later`). A Game never fails for Kith.
 */
export function setUpAfter(
  deps: CallDeps,
  who: Caller | null,
  call: { name: string; args: unknown; answer: { ok: boolean; value?: unknown } | null }
): void | Promise<void> {
  const { name, args, answer } = call
  if (deps.kith === undefined || who === null) return
  if (!NEW_GAME.has(name) || answer?.ok !== true || typeof answer.value !== 'string') return
  const { campaignId } = (args ?? {}) as { campaignId?: unknown }
  // The campaign they picked again (`newGame`): Kith may have let go of it meanwhile.
  const pick = typeof campaignId === 'string' ? { pick: campaignId } : {}
  return later(deps, kithOf(deps).link(answer.value, pick))
}

/**
 * A player's own call brought a unit into a Game that may be hidden meanwhile. What they did
 * stands either way, so a miss is reported, not thrown: the unit waits in the room and is theirs
 * again when the Game shows.
 */
async function broughtIn(deps: CallDeps, gameId: string): Promise<void> {
  await kithOf(deps)
    .closeIfAway(gameId)
    .catch(error => reportError(error, { where: 'kith.away', gameId }))
}

/** Have the room write its shared rows now, so the next list reads the change. */
async function republished<T>(room: GameRoomStub, value: T): Promise<T> {
  await room.republish()
  return value
}

/** The pilot a roll was made for, by name: their own, or one nobody holds. */
async function pilotNamed(
  who: Caller,
  gameId: string,
  pilotId: string | undefined,
  deps: CallDeps
): Promise<string | null> {
  if (pilotId === undefined) return null
  const units = await act(deps.game(gameId), who.person, 'units', undefined as never)
  const pilot = units.find(one => one.id === pilotId && one.kind === 'pilot')
  const theirs = pilot?.ownerId === null || pilot?.ownerId === who.person
  return theirs ? pilotLabelOf(pilot?.body) : null
}

const CALLS = {
  'games.listMine': async (who: Caller, _: object, deps: CallDeps) => {
    const list = () => gamesOf(deps.db, who.person)
    const [cameIn, listed] = await Promise.all([kithOf(deps).comeIn(who.accountId), list()])
    // On a Kith.town campaign from before they had an account here: in its Game from now.
    const games = cameIn ? await list() : listed
    const reads = await Promise.all(
      games.map(({ gameId }) => {
        const read = () => act(deps.game(gameId), who.person, 'read', undefined as never)
        return read().catch(read) // One room restarting would fail the whole list: asked once more.
      })
    )
    return reads.flatMap(read => (read === null ? [] : [gameView(read)]))
  },
  'games.memberships': async (who: Caller, _: object, deps: CallDeps) =>
    kithAway.membershipsOf(deps.db, who.person),
  'games.get': async (who: Caller, a: { gameId: string }, deps: CallDeps) => {
    const read = await act(deps.game(a.gameId), who.person, 'read', undefined as never)
    return read === null ? null : gameView(read)
  },
  /**
   * What each member is called, read from their account (their own profile
   * name, else Discord's) every time, so a roster never shows a stale or
   * missing name. Members only; a name nobody has is left out.
   */
  'games.names': async (who: Caller, a: { gameId: string }, deps: CallDeps) => {
    const accounts = await memberAccountNames(deps.db, a.gameId)
    if (!accounts.some(one => one.person === who.person)) return {}
    const named = await Promise.all(
      accounts.map(async ({ person, name }) => {
        const own = await deps.account(person).profile(person)
        return [person, shownProfile(own, { name, avatar_url: null }).displayName] as const
      })
    )
    return Object.fromEntries(named.filter((entry): entry is [string, string] => entry[1] !== null))
  },
  /** Who is on the Game's Kith.town campaign with no account here yet, so not in it: members only. */
  'games.waiting': async (who: Caller, a: { gameId: string }, deps: CallDeps) => {
    const [seat, waiting] = await Promise.all([
      membershipOf(deps.db, a.gameId, who.person),
      kithOf(deps).waiting(a.gameId)
    ])
    return seat === null ? [] : waiting
  },
  'games.create': async (
    who: Caller,
    { campaignId, ...a }: { name: string; templateOrigin?: string; campaignId?: string },
    deps: CallDeps
  ) =>
    newGame(who, { campaignId, template: a.templateOrigin }, deps, (room, profile) =>
      act(room, who.person, 'create', { ...a, profile })
    ),
  /** End the Game; `dropTemplateUnits` takes a template's untouched units with it. */
  'games.destroy': async (
    who: Caller,
    a: { gameId: string; dropTemplateUnits?: boolean },
    deps: CallDeps
  ) => {
    const ending = a.dropTemplateUnits === true ? ({ dropTemplateUnits: true } as const) : {}
    // One half deleted may have lost its rows: its room finishes, or refuses.
    const seat = await membershipOf(deps.db, a.gameId, who.person, { hidden: true })
    if (seat === null) await endGame(deps.game(a.gameId), who.person, ending)
    else await kithOf(deps, ending).end(who, a.gameId)
    return null
  },
  'games.setMediator': async (
    who: Caller,
    a: { gameId: string; userId: string; mediator: boolean },
    deps: CallDeps
  ) => {
    if (a.mediator && a.userId !== who.person) {
      await kithOf(deps).handOver(who, a.gameId, a.userId)
      return null
    }
    const room = deps.game(a.gameId)
    await act(room, who.person, 'setMediator', { userId: a.userId, mediator: a.mediator })
    await room.republish()
    return null
  },
  /** The Game's name or description (ADR-067 §3), the Mediator's to change. */
  'games.update': async (
    who: Caller,
    a: { gameId: string; name?: string; description?: string },
    deps: CallDeps
  ) => {
    const room = deps.game(a.gameId)
    const { gameId, name, description } = a
    // Refused before Kith is asked for the name that comes with it.
    if (description !== undefined) gameDescription(description)
    if (name !== undefined) await kithOf(deps).rename(who, gameId, gameName(name))
    // This site's own, whoever keeps the name.
    if (description !== undefined) await act(room, who.person, 'updateSettings', { description })
    return republished(room, null)
  },
  /** Leave (`userId` absent) or, as the Mediator, remove a member; their units go home first. */
  'games.removeMember': async (
    who: Caller,
    a: { gameId: string; userId?: string },
    deps: CallDeps
  ) => {
    const { gameId, userId = who.person } = a
    if (userId === who.person) await kithOf(deps).leave(who, gameId)
    else await kithOf(deps).remove(who, gameId, userId)
    return null
  },
  /**
   * Take an unused pre-generated Pilot, with its Mech, off the roster to the
   * Mediator's Builder (LG4-20); answers the ids that left. `games.putBack`
   * is its Undo.
   */
  'games.takeOffRoster': async (
    who: Caller,
    a: { gameId: string; pilotId: string },
    deps: CallDeps
  ) => {
    const room = deps.game(a.gameId)
    const answer = await room.shelve(who.person, a.pilotId)
    if (!answer.ok) throw new RoomRefusal(answer.refusal)
    return republished(room, answer.value)
  },
  'games.putBack': async (
    who: Caller,
    a: { gameId: string; unitIds: string[] },
    deps: CallDeps
  ) => {
    const room = deps.game(a.gameId)
    const answer = await room.unshelve(who.person, a.unitIds)
    if (!answer.ok) throw new RoomRefusal(answer.refusal)
    return republished(room, null)
  },
  /** The Game's plan (ADR-067 §4): its table runner's alone. */
  'plan.get': async (who: Caller, a: { gameId: string }, deps: CallDeps) =>
    act(deps.game(a.gameId), who.person, 'plan.get', undefined as never),
  /** The caller's own notes from when they ran the table, or null: any member's read. */
  'plan.mine': async (who: Caller, a: { gameId: string }, deps: CallDeps) =>
    act(deps.game(a.gameId), who.person, 'plan.mine', undefined as never),
  /** Null once kept; the plan as it is now when it is not one the save may replace (`was`). */
  'plan.set': async (
    who: Caller,
    a: {
      gameId: string
      plan: GamePlan
      was?: number[] | undefined
      saveId?: string | undefined
    },
    deps: CallDeps
  ) =>
    act(deps.game(a.gameId), who.person, 'plan.set', {
      plan: a.plan,
      was: a.was,
      saveId: a.saveId
    }),
  'games.setPrimaryCrawler': async (
    who: Caller,
    a: { gameId: string; crawlerId: string },
    deps: CallDeps
  ) => {
    await act(deps.game(a.gameId), who.person, 'setPrimaryCrawler', { crawlerId: a.crawlerId })
    return null
  },
  'invites.link': async (who: Caller, a: { gameId: string }, deps: CallDeps) =>
    kithOf(deps).invite(who, a.gameId),
  'invites.reset': async (who: Caller, a: { gameId: string }, deps: CallDeps) =>
    kithOf(deps).newInvite(who, a.gameId),
  'invites.redeem': async (who: Caller, a: { code: string }, deps: CallDeps) => {
    const { id: gameId, joined } = await kithOf(deps).join(who, a.code)
    await later(deps, broughtIn(deps, gameId))
    return { kind: joined ? ('joined' as const) : ('already' as const), gameId }
  },

  'templates.list': async () => templateList(),
  'templates.createGame': async (
    who: Caller,
    { campaignId, ...a }: { templateId: string; name?: string; campaignId?: string },
    deps: CallDeps
  ) =>
    newGame(who, { campaignId, template: a.templateId }, deps, (room, profile) =>
      act(room, who.person, 'createFromTemplate', { ...a, profile })
    ),

  'ownership.assign': async (
    who: Caller,
    a: { gameId: string; entityId: string; userId?: string },
    deps: CallDeps
  ) => {
    const args = { unitId: a.entityId, ...(a.userId === undefined ? {} : { userId: a.userId }) }
    await act(deps.game(a.gameId), who.person, 'assign', args)
    return null
  },
  'ownership.unassign': async (
    who: Caller,
    a: { gameId: string; entityId: string },
    deps: CallDeps
  ) => {
    await act(deps.game(a.gameId), who.person, 'unassign', { unitId: a.entityId })
    return null
  },

  'entities.remove': async (
    who: Caller,
    a: { gameId: string; entityId: string },
    deps: CallDeps
  ) => {
    await act(deps.game(a.gameId), who.person, 'removeUnit', { unitId: a.entityId })
    return null
  },
  'entities.removeCrawler': async (
    who: Caller,
    a: { gameId: string; crawlerId: string },
    deps: CallDeps
  ) => {
    await act(deps.game(a.gameId), who.person, 'removeUnit', { unitId: a.crawlerId })
    return null
  },
  'entities.locate': async (who: Caller, a: { kind: EntityKind; id: string }, deps: CallDeps) => {
    const found = await findUnit(who, a.kind, a.id, deps)
    if (found === null) return null
    return {
      id: a.id,
      gameId: found.home.kind === 'game' ? found.home.gameId : null,
      mayEdit: found.mayEdit,
      gmEdit: found.gmEdit
    }
  },
  /** A unit to another Game or the player's Builder (`gameId` null), as one handoff. */
  'entities.move': async (
    who: Caller,
    a: { kind: EntityKind; appId: string; gameId: string | null },
    deps: CallDeps
  ) => {
    const found = await findUnit(who, a.kind, a.appId, deps)
    if (found === null) throw new RoomRefusal('That build could not be found')
    const to: HomeAddress =
      a.gameId === null
        ? { kind: 'account', userId: who.person }
        : { kind: 'game', gameId: a.gameId }
    const from = found.home
    if (
      from.kind === to.kind &&
      (from.kind === 'game' ? from.gameId === (to as typeof from).gameId : true)
    ) {
      return null
    }
    const args = {
      leaseId: deps.newId(),
      unitId: a.appId,
      actor: who.person,
      to,
      at: Date.now()
    }
    try {
      await handOff(homeOf(from, deps), homeOf(to, deps), args)
    } catch (error) {
      // A room's refusal loses its class over RPC; its words are the player's.
      if (error instanceof Error && error.name === 'RoomRefusal')
        throw new RoomRefusal(error.message)
      throw error
    }
    return null
  },

  'channelBindings.mine': async (who: Caller, _: object, deps: CallDeps) => {
    const [theirs, personal] = await Promise.all([
      gamesOf(deps.db, who.person),
      soloBindingView(deps.db, who.person)
    ])
    const games = await Promise.all(
      theirs.map(async game => ({
        gameId: game.gameId,
        gameName: game.name,
        mayBind: mayBindChannel(game),
        binding: await gameBindingView(deps.db, game.gameId)
      }))
    )
    return { personal, games }
  },
  'channelBindings.places': async (who: Caller, _a: object, deps: CallDeps) =>
    bindablePlaces(deps.bot, who.discordId),
  'channelBindings.bindPicked': async (
    who: Caller,
    a: { gameId: string; channelId: string },
    deps: CallDeps
  ) => bindPicked(deps.db, deps.bot, who, a),
  'channelBindings.current': async (who: Caller, a: { gameId?: string }, deps: CallDeps) => {
    if (a.gameId === undefined) return soloBindingView(deps.db, who.person)
    const [read, binding] = await Promise.all([
      act(deps.game(a.gameId), who.person, 'read', undefined as never),
      gameBindingView(deps.db, a.gameId)
    ])
    return read === null ? null : binding
  },
  ...KITH_CALLS,
  ...ABSENCE_CALLS,
  /**
   * A roll made on a unit's sheet: kept in its Campaign's rolls, and posted to the channel its
   * Mediator bound. `forUnit`: the sheet of a player who is out, their Mediator rolling for them.
   */
  'channelBindings.postRoll': async (
    who: Caller,
    a: {
      gameId: string
      pilotId?: string
      forUnit?: string
      roll: { tableName: string; rolls: number[]; label?: string | undefined }
    },
    deps: CallDeps
  ): Promise<PostRollResult> => {
    const { gameId } = a
    const [read, binding] = await Promise.all([
      act(deps.game(gameId), who.person, 'read', undefined as never),
      gameBindingView(deps.db, gameId)
    ])
    if (read === null) throw new RoomRefusal('Not a member of this Campaign')
    const { tableName, rolls, label } = a.roll
    const postable = isPostableRoll(tableName, rolls)
    const byGm = a.forUnit !== undefined
    const character =
      a.forUnit !== undefined
        ? await rolledFor(who, { gameId, unitId: a.forUnit, pilotId: a.pilotId }, deps)
        : postable
          ? await pilotNamed(who, gameId, a.pilotId, deps)
          : null
    const named = character ?? (await profileOf(deps, who)).displayName ?? 'Crewmate'
    const roller = byGm ? `Mediator for ${named}` : named
    // The roll stands, and posts, whatever comes of keeping it.
    if (postable)
      await keepRoll(deps.game(gameId), who.person, a.roll, { roller, character, byGm }).catch(
        error => reportError(error, { where: 'rolls.keep', gameId })
      )
    if (binding === null) return { kind: 'unbound' }
    const { channelId } = binding
    if (!postable) {
      return { kind: 'failed', channelId, message: 'That roll cannot be posted.' }
    }
    const bot = deps.bot
    if (bot === undefined) {
      return { kind: 'failed', channelId, message: 'Posting to Discord is not set up.' }
    }
    const game = await nameWhereShared(deps.db, gameId, channelId)
    // A test account or one without Discord (`account:`) owns no Discord message.
    const isDiscord = !who.discordId.startsWith('test:') && !who.discordId.startsWith('account:')
    const request: PostRollRelayRequest = {
      channelId,
      tableName,
      rolls,
      roller,
      ...(game === undefined ? {} : { game }),
      ...(label !== undefined && label !== tableName
        ? { label: label.slice(0, ROLL_LABEL_MAX) }
        : {}),
      ...(isDiscord ? { ownerDiscordId: who.discordId } : {})
    }
    const answer = await relayClient(bot).post(BOT_RELAY_POST_ROLL_PATH, request)
    if (answer.ok) return { kind: 'posted', channelId, messageId: answer.messageId }
    console.warn(`[gameCalls] postRoll to ${channelId} failed: ${answer.message}`)
    return { kind: 'failed', channelId, message: answer.message }
  }
} satisfies Record<
  string,
  Call | ((who: Caller | null, args: never, deps: CallDeps) => Promise<unknown>)
>

/** Every call by name, as a client names it (`../../replica/roomCalls.ts`). */
export type GameCallName = keyof typeof CALLS

/** What a call takes, as its page sends it; none for a call that takes none. */
export type GameCallArgs<N extends GameCallName> =
  Parameters<(typeof CALLS)[N]> extends [unknown, infer A, ...unknown[]] ? A : Record<string, never>

/** What a call answers. */
export type GameCallResult<N extends GameCallName> = Awaited<ReturnType<(typeof CALLS)[N]>>

/** The call a signed-out visitor may make: the template list. An invite's preview is a Worker route. */
const SIGNED_OUT: ReadonlySet<string> = new Set(['templates.list'])

/**
 * One call, by name, for `asking`; a `RoomRefusal` comes back as an answer. Who is asking may
 * still be being read, and whether the Game is hidden is read beside it.
 */
export async function gameCall(
  name: string,
  args: unknown,
  asking: Caller | null | Promise<Caller | null>,
  deps: CallDeps
): Promise<{ ok: true; value: unknown } | { ok: false; refusal: string } | null> {
  if (!Object.hasOwn(CALLS, name)) return null
  const call = CALLS[name as GameCallName] as (
    who: Caller | null,
    args: unknown,
    deps: CallDeps
  ) => Promise<unknown>
  const parsed = CALL_ARGS[name as GameCallName].safeParse(args ?? {})
  const { gameId } = (parsed.data ?? {}) as { gameId?: string | null }
  const [who, hidden] = await Promise.all([asking, kithAway.awayAnswer(deps.db, name, gameId)])
  if (who === null && !SIGNED_OUT.has(name)) return { ok: false, refusal: 'Sign in first' }
  if (!parsed.success) return { ok: false, refusal: 'Not what that call takes' }
  if (hidden !== null) return hidden
  try {
    const value = await call(who, parsed.data, deps)
    return { ok: true, value }
  } catch (error) {
    if (error instanceof RoomRefusal || error instanceof CampaignRefusal)
      return { ok: false, refusal: error.message }
    throw error
  } finally {
    if (kithAway.BRINGS_IN.has(name) && gameId) await later(deps, broughtIn(deps, gameId))
  }
}
