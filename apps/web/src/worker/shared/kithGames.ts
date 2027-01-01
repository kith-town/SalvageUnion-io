/**
 * This site's own half of keeping Campaigns on Kith.town (docs/architecture/kith.md §11): its
 * Games, their rooms and their Discord channels. Everything else is the kit's, the same on every
 * game site (`kithCampaigns` of `kithtown/kith/worker`): starting one, linking it, taking
 * Kith.town's copies, changing it, hiding it, letting it go. A Game's id is its key here and what
 * Kith.town knows it by, and an account's id is the rooms' name for whoever signs in with it.
 */

import type { CampaignCopy } from 'kithtown/client'
import type {
  CampaignSite,
  KithCampaigns,
  SiteChannels,
  SiteInvites,
  SitePerson
} from 'kithtown/kith/worker'
import { kithCampaigns } from 'kithtown/kith/worker'
import { d1Sql } from 'kithtown/worker/d1'
import { SITE_URL } from '../../lib/siteUrl'
import { GAME_NAME_MAX } from '../../rooms/game/roster'
import { RoomRefusal } from '../../rooms/refusal'
import { HAND_OFF } from '../auth'
import type { GameRoomStub } from '../roomStubs'
import { profileOf } from './accounts'
import { bindChannel, bindingBy, bindingsIn } from './channelBindings'
import type { SharedDb } from './db'
import type { CallDeps } from './gameCalls'
import { gameOfInvite } from './games'
import { KITH_WORDS } from './kithWords'
import { outwardName } from './people'
import { bindablePlaces } from './pickedChannel'
import { bringBack } from './rejoin'
import { act } from './unitHomes'

/** What keeping a Campaign on Kith.town reaches: a call's deps, whoever made it. */
export type KithGamesDeps = Pick<
  CallDeps,
  'db' | 'game' | 'account' | 'bot' | 'kith' | 'newId' | 'waitUntil'
>

/** The Campaigns here, as Kith.town keeps them. */
export const kithOf = (deps: KithGamesDeps, ending: Ending = {}): KithCampaigns =>
  kithCampaigns(gamesOnKith(deps, ending))

/** How a Game is deleted: `dropTemplateUnits` takes a template's untouched units with it. */
type Ending = { dropTemplateUnits?: true }

function gamesOnKith(deps: KithGamesDeps, ending: Ending): CampaignSite {
  const { db, game, account } = deps
  return {
    sql: d1Sql(db as never),
    naming: HAND_OFF,
    kith: deps.kith,
    takes: null,
    nameMax: GAME_NAME_MAX,
    runner: 'Mediator',
    words: KITH_WORDS,
    newId: deps.newId,
    ...(deps.waitUntil ? { waitUntil: deps.waitUntil } : {}),
    url: gameId => `${SITE_URL}/campaigns/${gameId}`,

    async read(gameId) {
      const [row, members] = await Promise.all([
        db
          .prepare('select name from games where game_id = ?1')
          .bind(gameId)
          .first<{ name: string }>(),
        membersOf(db, gameId)
      ])
      if (row === null) return null
      // One from before a Campaign had one Mediator may have more: the others play in it.
      const gm = members.find(one => one.mediator)?.person ?? null
      return {
        siteCampaignId: gameId,
        name: row.name,
        gm,
        players: members.filter(one => one.person !== gm).map(one => one.person)
      }
    },
    async find(gameId) {
      const row = await db
        .prepare('select game_id from games where game_id = ?1')
        .bind(gameId)
        .first()
      return row === null ? null : gameId
    },
    async make({ siteCampaignId: gameId, name, gm }) {
      const who = named(gm)
      const profile = await profileOf(deps, who)
      await started(deps, who.person, gameId, () =>
        act(game(gameId), who.person, 'create', { name, profile })
      )
      return gameId
    },

    async handOver(gameId, to) {
      const room = game(gameId)
      // Tried again after its rows didn't land, the room has it done already.
      const now = await act(room, to.accountId, 'membership', undefined as never)
      if (now?.mediator !== true)
        await act(room, await mediatorOf(db, gameId), 'setMediator', {
          userId: to.accountId,
          mediator: true
        })
      await room.republish()
    },
    async rename(gameId, name, by) {
      await act(game(gameId), by.accountId, 'updateSettings', { name })
      await game(gameId).republish()
    },
    async unseat(gameId, accountId, by) {
      const answer = await game(gameId).dismiss(by.accountId, accountId)
      if (!answer.ok) throw new RoomRefusal(answer.refusal)
      await game(gameId).republish()
    },
    end: (gameId, by) => endGame(game(gameId), by.accountId, ending),
    invites: invitesOf(deps),
    stops: { hear: (gameId, told) => game(gameId).hearStop(told) },

    // The room's own word on who is in it, whatever the shared rows missed.
    refresh: async gameId => void (await game(gameId).republish()),
    async keep(gameId, { number, name, gm, joins, goes, shown }) {
      const room = game(gameId)
      const [players] = await Promise.all([
        Promise.all(
          joins.map(async one => ({
            userId: one.accountId,
            ...(await profileOf(deps, named(one)))
          }))
        ),
        // Noted first, as every join is, so deleting an account finds the Game.
        ...joins.map(one => account(one.accountId).joinedGame(gameId))
      ])
      const moved = await room.keep({
        number,
        name,
        mediator: gm.accountId,
        joins: players,
        goes: goes.map(({ accountId, removed }) => ({ userId: accountId, removed }))
      })
      // Back after a removal: what it took comes back too.
      if (shown)
        for (const { accountId } of joins)
          await bringBack(room, account(accountId), gameId, accountId, deps.newId)
      return moved
    },
    async newInvite(gameId) {
      const room = game(gameId)
      await act(room, await mediatorOf(db, gameId), 'resetInvite', undefined as never)
      await room.republish()
    },

    hide: gameId => game(gameId).sendHome(),
    show: gameId => returnAll(deps, gameId),
    // Every member's open tabs read their list again: nothing else tells one who had no units to
    // come back. Best effort: a tab not told has the list right at its next read.
    async shown(gameId) {
      const members = await membersOf(db, gameId)
      await Promise.allSettled(members.map(({ person }) => account(person).gamesChanged()))
    },

    async characters(gameId) {
      const pilots = await game(gameId).pilotsShown()
      if (pilots === null) throw new Error('its room has no campaign')
      return pilots.map(({ person, ...shown }) => ({ accountId: person, ...shown }))
    },
    channels: channelsOf(deps)
  }
}

/** The Game ends: everybody's units go to their Builder, and its rows with it. */
export async function endGame(room: GameRoomStub, person: string, ending: Ending): Promise<void> {
  const answer = await room.disband(person, ending)
  if (!answer.ok) throw new RoomRefusal(answer.refusal)
  await room.republish()
}

/** The Game's own invites: for one not on Kith.town, and for somebody Kith.town can't name. */
function invitesOf(deps: KithGamesDeps): SiteInvites {
  const { db, game, account } = deps
  const codeOf = (gameId: string, mediator: string) =>
    act(game(gameId), mediator, 'inviteCode', undefined as never)
  return {
    of: code => gameOfInvite(db, code.trim().toUpperCase()),
    async code(gameId, { accountId }) {
      const code = await codeOf(gameId, accountId)
      await game(gameId).republish()
      return code
    },
    async renew(gameId, { accountId }) {
      const { code } = await act(game(gameId), accountId, 'resetInvite', undefined as never)
      await game(gameId).republish()
      return code
    },
    async seat(gameId, { accountId }, followed) {
      const room = game(gameId)
      const [profile, code] = await Promise.all([
        profileOf(deps, named({ accountId, name: '' })),
        // Kith.town's, from somebody it can't name: in by the room's own.
        followed ?? mediatorOf(db, gameId).then(mediator => codeOf(gameId, mediator)),
        // Noted before the join, as a start is. A refused join leaves a note for a Game
        // they are not in, which deletion's forget passes over.
        account(accountId).joinedGame(gameId)
      ])
      // Back after a removal: what it took comes back too (r6 C7).
      if ((await act(room, accountId, 'redeem', { code, profile })) === 'joined')
        await bringBack(room, account(accountId), gameId, accountId, deps.newId)
      await room.republish()
    }
  }
}

const named = ({ accountId }: SitePerson) => ({ accountId, person: accountId })

type Seat = { person: string; mediator: boolean }

/** Who is in a Game by its shared rows, in the order they came. */
async function membersOf(db: SharedDb, gameId: string): Promise<Seat[]> {
  const { results } = await db
    .prepare(
      'select person_id as person, mediator from memberships where game_id = ?1 order by rowid'
    )
    .bind(gameId)
    .all<{ person: string; mediator: number }>()
  return results.map(({ person, mediator }) => ({ person, mediator: mediator === 1 }))
}

async function mediatorOf(db: SharedDb, gameId: string): Promise<string> {
  const gm = (await membersOf(db, gameId)).find(one => one.mediator)
  if (gm === undefined) throw new Error('that Game has no Mediator')
  return gm.person
}

/**
 * Start Game `gameId` as `person`: their account room notes it first, so deleting the account
 * finds it even if its shared rows never land. A refused start was never theirs: the note goes.
 */
export async function started<T>(
  { game, account }: Pick<CallDeps, 'game' | 'account'>,
  person: string,
  gameId: string,
  start: () => Promise<T>
): Promise<T> {
  await account(person).joinedGame(gameId)
  const answer = await start().catch(async error => {
    if (error instanceof RoomRefusal) await account(person).leftGame(gameId)
    throw error
  })
  await game(gameId).republish()
  return answer
}

/** Every member's units back from their Builder, those still there. */
async function returnAll(deps: KithGamesDeps, gameId: string): Promise<void> {
  const room: GameRoomStub = deps.game(gameId)
  const missed: unknown[] = []
  for (const { person } of await membersOf(deps.db, gameId))
    await bringBack(room, deps.account(person), gameId, person, deps.newId, { quiet: true }).catch(
      error => missed.push(error)
    )
  // Still owed: the doors stay shut until Kith asks again and they come too.
  if (missed.length > 0) throw missed[0]
  await room.shownAgain()
}

/** Kith.town's channel for a Game stands beside the one its Mediator binds for rolls (kith.md §3). */
function channelsOf({ db, bot }: Pick<KithGamesDeps, 'db' | 'bot'>): SiteChannels {
  const ofKith = async (gameId: string) => (await bindingBy(db, 'kith', gameId))?.channel_id ?? null
  const linkOf = async (gameId: string) =>
    (
      await db
        .prepare('select kith_campaign_id as link from kith_campaigns where id = ?1')
        .bind(gameId)
        .first<{ link: string | null }>()
    )?.link ?? null

  /** Only one the bot says, now, its Mediator can see, as the picker asks. */
  async function bind(
    gameId: string,
    { channelId }: NonNullable<CampaignCopy['channel']>
  ): Promise<boolean> {
    const [was, link, person] = await Promise.all([
      ofKith(gameId),
      linkOf(gameId),
      mediatorOf(db, gameId)
    ])
    const { servers } = await bindablePlaces(bot, await outwardName(db, person))
    const server = servers.find(one => one.channels.some(c => c.channelId === channelId))
    const channel = server?.channels.find(c => c.channelId === channelId)
    if (server === undefined || channel === undefined) return false
    // Another Game's is shared; somebody's solo play is not. The bot may take seconds: one its
    // Mediator bound meanwhile stays, and an unlink binds nothing.
    const held = await bindingsIn(db, 'channel', channelId)
    if (held.some(one => one.game_id === null || one.game_id === gameId)) return false
    if ((await ofKith(gameId)) !== was || (await linkOf(gameId)) !== link) return false
    const { ok } = await bindChannel(db, person, {
      channelId,
      gameId,
      channelName: channel.name,
      categoryId: channel.categoryId,
      guildId: server.guildId,
      fromKith: true
    })
    return ok
  }

  return {
    has: async (gameId, channelId) =>
      (await bindingsIn(db, 'channel', channelId)).some(one => one.game_id === gameId),
    ofKith,
    bind,
    async unbind(gameId, channelId) {
      await db
        .prepare(
          'delete from channel_bindings where game_id = ?1 and from_kith = 1 and channel_id = ?2'
        )
        .bind(gameId, channelId)
        .run()
    }
  }
}
