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
 * (the shared database's `gamesOf` and `gameOfInvite`) and asks them. After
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
import type { GameRead, Profile } from '../../rooms/game/roster'
import { gameDescription } from '../../rooms/game/roster'
import { templateList } from '../../rooms/game/template'
import type { HomeAddress, UnitHome } from '../../rooms/handoff'
import { handOff } from '../../rooms/handoff'
import { RoomRefusal } from '../../rooms/refusal'
import type { GameRoomStub } from '../roomStubs'
import { shownProfile, signInProfile } from './accounts'
import { gameBindingView, rollChannel, soloBindingView } from './channelBindings'
import type { SharedDb } from './db'
import { CALL_ARGS } from './gameCallArgs'
import { gameOfInvite, gamesOf, memberAccountNames, membershipOf } from './games'
import type { KithIntent } from './kith'
import { answerKith, hideKith, kithCharacter, kithTable, linkKith, setUpAfter } from './kith'
import * as kithAway from './kithAway'
import { throughKith } from './kithChange'
import { noteKithRemoval, seatOnKith } from './kithSeats'
import { kithStart, START_REFUSALS, startOnKith } from './kithStart'
import { bindablePlaces, bindHere, bindPicked, launchAnswer } from './launchBinding'
import type { Named } from './people'
import { outwardName } from './people'
import { bringBack } from './rejoin'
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
  /** Asked by Kith (`KithSite`): a join that never clears a removal made here, a Game on Kith already. */
  fromKith?: true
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

/** What a roster shows of the player: their own name and avatar, else Discord's. */
async function profileOf(deps: CallDeps, who: Caller): Promise<Profile> {
  const [discord, own] = await Promise.all([
    signInProfile(deps.db, who.accountId),
    deps.account(who.person).profile(who.person)
  ])
  return shownProfile(own, discord)
}

/** A code as every door reads it. */
const normalized = (code: string) => code.trim().toUpperCase()

/**
 * Start Game `gameId` as the player: their account room notes it first, so deleting the account
 * finds it even if its shared rows never land. A refused start was never theirs: the note goes.
 */
async function started<T>(who: Caller, gameId: string, deps: CallDeps, start: () => Promise<T>) {
  const account = deps.account(who.person)
  await account.joinedGame(gameId)
  const answer = await start().catch(async error => {
    if (error instanceof RoomRefusal) await account.leftGame(gameId)
    throw error
  })
  return republished(deps.game(gameId), answer)
}

/** A new Game, its Mediator the player, from `template` (or none), on the Kith.town campaign they picked if any. */
function newGame(
  who: Caller,
  { campaignId, template }: { campaignId: string | undefined; template: string | undefined },
  deps: CallDeps,
  create: (room: GameRoomStub, profile: Profile) => Promise<string | null>
): Promise<string> {
  const made = startOnKith(deps, who, campaignId, async gameId => {
    const profile = await profileOf(deps, who)
    const from = await started(who, gameId, deps, () => create(deps.game(gameId), profile))
    // Tried again (`startOnKith`), and the first try had made it after all, another way: it still
    // gets its Kith side. A room from before it said so answers undefined.
    if (!campaignId || from === undefined || from === (template ?? null)) return gameId
    const answer = { ok: true, value: gameId }
    await setUpAfter(deps, who, { name: 'games.create', args: { campaignId }, answer })
    throw new RoomRefusal(START_REFUSALS.already)
  })
  // Finished though the page closes: Kith may have noted the pick by then.
  if (campaignId) deps.waitUntil?.(made.catch(() => null))
  return made
}

/** Have the room write its shared rows now, so the next list reads the change. */
async function republished<T>(room: GameRoomStub, value: T): Promise<T> {
  await room.republish()
  return value
}

/** Who a roll card says rolled: the pilot, when the player may see it there, else the player. */
async function rollerName(
  who: Caller,
  gameId: string | null,
  pilotId: string | undefined,
  deps: CallDeps
) {
  if (pilotId !== undefined && gameId !== null) {
    const unit = await act(deps.game(gameId), who.person, 'unit', { unitId: pilotId })
    const named = unit?.kind === 'pilot' ? pilotLabelOf(unit.body) : null
    if (named !== null) return named
  }
  return (await profileOf(deps, who)).displayName ?? 'Crewmate'
}

/** What Kith's calls reach of a call's deps. */
const kithDeps = (deps: CallDeps) => ({
  db: deps.db,
  game: (gameId: string) => deps.game(gameId) as never,
  kith: deps.kith,
  bot: deps.bot
})

const CALLS = {
  'games.listMine': async (who: Caller, _: object, deps: CallDeps) => {
    const games = await gamesOf(deps.db, who.person)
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
  /**
   * The caller's Games with a session running: a Reference page's session bar
   * holds no socket. Each says whose door it is (r3 H3): the caller mediates,
   * or the one pilot assigned to them there, whose seat the door opens.
   */
  'games.liveSessions': async (who: Caller, _: object, deps: CallDeps) => {
    const games = await gamesOf(deps.db, who.person)
    const live = games.map(async ({ gameId }) => {
      const room = deps.game(gameId)
      const session = await act(room, who.person, 'session.state', undefined as never)
      const read = session.live ? await act(room, who.person, 'read', undefined as never) : null
      if (read === null) return null
      const units = await act(room, who.person, 'units', undefined as never)
      const mine = units.filter(unit => unit.kind === 'pilot' && unit.ownerId === who.person)
      const seat = mine.length === 1 ? mine[0] : undefined
      return {
        gameId,
        name: read.name,
        startedAt: session.startedAt,
        ...(read.mediator ? { mediator: true as const } : {}),
        ...(seat === undefined ? {} : { pilotId: seat.id })
      }
    })
    return (await Promise.all(live)).filter(game => game !== null)
  },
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
    if ((await membershipOf(deps.db, a.gameId, who.person)) === null) return {}
    const accounts = await memberAccountNames(deps.db, a.gameId)
    const named = await Promise.all(
      accounts.map(async ({ person, name }) => {
        const own = await deps.account(person).profile(person)
        return [person, shownProfile(own, { name, avatar_url: null }).displayName] as const
      })
    )
    return Object.fromEntries(named.filter((entry): entry is [string, string] => entry[1] !== null))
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
    const room = deps.game(a.gameId)
    const tellKith = await kithAway.whenGone(deps, who, a.gameId)
    const answer = await room.disband(
      who.person,
      a.dropTemplateUnits === true ? { dropTemplateUnits: true } : {}
    )
    if (!answer.ok) throw new RoomRefusal(answer.refusal)
    await republished(room, null)
    return tellKith()
  },
  'games.setMediator': async (
    who: Caller,
    a: { gameId: string; userId: string; mediator: boolean },
    deps: CallDeps
  ) => {
    const room = deps.game(a.gameId)
    const change = a.mediator ? { mediator: a.userId } : {}
    return throughKith(deps, who, a.gameId, change, () =>
      act(room, who.person, 'setMediator', { userId: a.userId, mediator: a.mediator })
    )
  },
  /** The Game's name or description (ADR-067 §3), the Mediator's to change. */
  'games.update': async (
    who: Caller,
    a: { gameId: string; name?: string; description?: string },
    deps: CallDeps
  ) => {
    const room = deps.game(a.gameId)
    const { gameId, ...patch } = a
    // Refused before Kith is told the name that comes with it.
    if (a.description !== undefined) gameDescription(a.description)
    return throughKith(deps, who, gameId, { name: a.name }, () =>
      act(room, who.person, 'updateSettings', patch)
    )
  },
  /** Leave (`userId` absent) or, as the Mediator, remove a member; their units go home first. */
  'games.removeMember': async (
    who: Caller,
    a: { gameId: string; userId?: string },
    deps: CallDeps
  ) => {
    const room = deps.game(a.gameId)
    const answer = await room.dismiss(who.person, a.userId ?? who.person)
    if (!answer.ok) throw new RoomRefusal(answer.refusal)
    if (a.userId !== undefined && a.userId !== who.person)
      await noteKithRemoval(deps.db, a.gameId, outwardName(deps.db, a.userId), true)
    return republished(room, null)
  },
  /**
   * Take an unused pre-generated Pilot, with its Mech, off the roster to the
   * Mediator's Training Bay (LG4-20); answers the ids that left. `games.putBack`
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
  'invites.link': async (who: Caller, a: { gameId: string }, deps: CallDeps) => {
    const room = deps.game(a.gameId)
    return republished(room, await act(room, who.person, 'inviteCode', undefined as never))
  },
  'invites.reset': async (who: Caller, a: { gameId: string }, deps: CallDeps) => {
    const room = deps.game(a.gameId)
    const { code } = await act(room, who.person, 'resetInvite', undefined as never)
    return republished(room, code)
  },
  'invites.redeem': async (who: Caller, a: { code: string }, deps: CallDeps) => {
    const gameId = await gameOfInvite(deps.db, normalized(a.code))
    if (gameId === null) throw new RoomRefusal('That invite link is not valid')
    const room = deps.game(gameId)
    const profile = await profileOf(deps, who)
    // Noted before the join, as a start is. A refused join leaves a note for a Game
    // they are not in, which deletion's forget passes over.
    await deps.account(who.person).joinedGame(gameId)
    const kind = await act(room, who.person, 'redeem', { code: a.code, profile })
    // Back after a removal: what it took comes back too (r6 C7).
    if (kind === 'joined')
      await bringBack(room, deps.account(who.person), gameId, who.person, deps.newId)
    const done = await republished(room, { kind, gameId })
    await kithAway.broughtIn(deps, gameId)
    if (deps.fromKith !== true) {
      await noteKithRemoval(deps.db, gameId, who.discordId, false)
      // A new player only: a member (the Mediator too) opening the link again sends nothing.
      if (kind === 'joined') await seatOnKith(deps, gameId, who)
    }
    return done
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
      mayEdit: found.mayEdit
    }
  },
  /** A unit to another Game or the player's Training Bay (`gameId` null), as one handoff. */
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
    const games = []
    for (const game of await gamesOf(deps.db, who.person)) {
      games.push({
        gameId: game.gameId,
        gameName: game.name,
        mayBind: mayBindChannel(game),
        binding: await gameBindingView(deps.db, game.gameId)
      })
    }
    return { personal: await soloBindingView(deps.db, who.person), games }
  },
  // The Activity's launch: the Game bound where it opened, or the one-tap bind (ADR-068 §6).
  'channelBindings.launch': async (who: Caller, a: { channelId: string }, deps: CallDeps) =>
    launchAnswer(deps.db, deps.bot, who.person, a.channelId),
  'channelBindings.bindHere': async (
    who: Caller,
    a: { channelId: string; gameId: string; instanceId: string; discordId?: string },
    deps: CallDeps
  ) => bindHere(deps.db, deps.bot, who, a, deps.kith),
  'channelBindings.places': async (who: Caller, _a: object, deps: CallDeps) =>
    bindablePlaces(deps.bot, who.discordId),
  'channelBindings.bindPicked': async (
    who: Caller,
    a: { gameId: string; channelId: string },
    deps: CallDeps
  ) => bindPicked(deps.db, deps.bot, who, a),
  'channelBindings.current': async (who: Caller, a: { gameId?: string }, deps: CallDeps) => {
    if (a.gameId === undefined) return soloBindingView(deps.db, who.person)
    const read = await act(deps.game(a.gameId), who.person, 'read', undefined as never)
    return read === null ? null : rollChannel(deps.db, who.person, a.gameId)
  },
  // A Game run on Kith (ADR-070, `./kith.ts`).
  'kith.start': async (who: Caller, a: { link?: true }, deps: CallDeps) => kithStart(deps, who, a),
  'kith.table': async (who: Caller, a: { gameId: string }, deps: CallDeps) =>
    kithTable(kithDeps(deps), who, a),
  'kith.character': async (who: Caller, a: { gameId: string }, deps: CallDeps) =>
    kithCharacter(kithDeps(deps), who, a),
  'kith.link': async (who: Caller, a: { gameId: string; link: string | null }, deps: CallDeps) =>
    linkKith(kithDeps(deps), who, a),
  'kith.hide': async (who: Caller, a: { gameId: string; hidden: boolean }, deps: CallDeps) =>
    hideKith(kithDeps(deps), who, a),
  'kith.answer': async (
    who: Caller,
    a: { gameId: string; sessionId: string; intent: KithIntent },
    deps: CallDeps
  ) => answerKith(kithDeps(deps), who, a),
  'channelBindings.postRoll': async (
    who: Caller,
    a: {
      gameId?: string
      pilotId?: string
      roll: { tableName: string; rolls: number[]; label?: string | undefined }
    },
    deps: CallDeps
  ): Promise<PostRollResult> => {
    const gameId = a.gameId ?? null
    if (gameId !== null) {
      const read = await act(deps.game(gameId), who.person, 'read', undefined as never)
      if (read === null) throw new RoomRefusal('Not a member of this Campaign')
    }
    const binding = await rollChannel(deps.db, who.person, gameId)
    if (binding === null) return { kind: 'unbound' }
    const { channelId } = binding
    const { tableName, rolls, label } = a.roll
    if (!isPostableRoll(tableName, rolls)) {
      return { kind: 'failed', channelId, message: 'That roll cannot be posted.' }
    }
    const bot = deps.bot
    if (bot === undefined) {
      return { kind: 'failed', channelId, message: 'Posting to Discord is not set up.' }
    }
    const roller = await rollerName(who, gameId, a.pilotId, deps)
    // A test account or one without Discord (`account:`) owns no Discord message.
    const isDiscord = !who.discordId.startsWith('test:') && !who.discordId.startsWith('account:')
    const request: PostRollRelayRequest = {
      channelId,
      tableName,
      rolls,
      roller,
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

/** One call, by name, for `who`; a `RoomRefusal` comes back as an answer. */
export async function gameCall(
  name: string,
  args: unknown,
  who: Caller | null,
  deps: CallDeps
): Promise<{ ok: true; value: unknown } | { ok: false; refusal: string } | null> {
  if (!Object.hasOwn(CALLS, name)) return null
  if (who === null && !SIGNED_OUT.has(name)) return { ok: false, refusal: 'Sign in first' }
  const call = CALLS[name as GameCallName] as (
    who: Caller | null,
    args: unknown,
    deps: CallDeps
  ) => Promise<unknown>
  const parsed = CALL_ARGS[name as GameCallName].safeParse(args ?? {})
  if (!parsed.success) return { ok: false, refusal: 'Not what that call takes' }
  const { gameId } = parsed.data as { gameId?: string | null }
  const hidden = await kithAway.awayAnswer(deps.db, name, gameId)
  if (hidden !== null) return hidden
  try {
    const value = await call(who, parsed.data, deps)
    return { ok: true, value }
  } catch (error) {
    if (error instanceof RoomRefusal) return { ok: false, refusal: error.message }
    throw error
  } finally {
    // Refused too: one linked whose name was missed is linked all the same.
    if (kithAway.BRINGS_IN.has(name) && gameId) await kithAway.broughtIn(deps, gameId)
  }
}
