import { applyOp } from 'game-domain/ops/applyOp'
import type { StopHeard } from 'kithtown/kith/worker'
import { migrateRoom as migrate } from 'kithtown/kith/worker/rooms'
import { bunSql } from '../../../rooms/__tests__/bunSql'
import type { GameActName } from '../../../rooms/game/acts'
import { runAct } from '../../../rooms/game/acts'
import type { KeptRoster } from '../../../rooms/game/copied'
import { followCopy, isNewest } from '../../../rooms/game/copied'
import { GameRoomLogic } from '../../../rooms/game/gameRoomLogic'
import { gamePublished } from '../../../rooms/publish'
import { RoomRefusal } from '../../../rooms/refusal'
import { GAME_ROOM } from '../../../rooms/schemas'
import type { GameRoomStub } from '../../roomStubs'
import type { CallDeps } from '../gameCalls'
import { gameCall, setUpAfter } from '../gameCalls'
import { RoomPublisher } from '../roomRows'
import { signedIn, testDb } from './d1'

/**
 * The Games calls over real Game room logic and the shared database in memory: each room a
 * `GameRoomLogic`, its shared rows written as the Durable Object's publisher writes them.
 */

/** People Kith.town can know, named here by their account ids. */
const known = (discordId: string, accountId: string) => ({
  discordId,
  person: accountId,
  accountId
})
export const ORG = known('900000000000000001', 'a-org')
export const PLAYER = known('900000000000000002', 'a-player')

export function world(over: Partial<CallDeps> = {}) {
  const db = testDb()
  signedIn(db, { ...ORG, name: 'org' }, { ...PLAYER, name: 'Rosa' })
  const games = new Map<string, GameRoomStub>()
  let ids = 0
  const game = (gameId: string): GameRoomStub => {
    const known = games.get(gameId)
    if (known !== undefined) return known
    const sql = bunSql()
    migrate(sql, GAME_ROOM)
    const logic = new GameRoomLogic(sql, { applyOp })
    let ended = false
    const publisher = new RoomPublisher(db, `game:${gameId}`, null, () =>
      ended
        ? { sheets: [], homebrew: [], roster: { gameId, game: null } }
        : gamePublished(logic.store, gameId)
    )
    const stub = {
      act: async (actor: string, name: GameActName, args: never) =>
        runAct({ room: logic, actor, gameId, at: Date.now() }, name, args),
      republish: () => publisher.republish(),
      // The room's own disband also delivers each unit home; here it only ends the Game and its shared rows.
      disband: async (actor: string, opts?: { dropTemplateUnits?: boolean }) => {
        try {
          logic.roster.disband(actor, Date.now(), opts)
          ended = true
          await publisher.republish()
          return { ok: true, value: null }
        } catch (error) {
          if (error instanceof RoomRefusal) return { ok: false, refusal: error.message }
          throw error
        }
      },
      // The room's own also hands units home; here it only follows the roster.
      keep: async (copy: KeptRoster) => {
        const at = Date.now()
        if (!isNewest(logic, copy.number)) return false
        let changed = followCopy(logic, copy, at) !== null
        for (const { userId, removed } of copy.goes) {
          if (logic.store.member(userId) === null) continue
          changed = true
          logic.roster.letGo(copy.mediator, userId, removed, at)
          logic.forget(userId, at)
        }
        await publisher.republish()
        return changed
      },
      forget: async (userId: string) => logic.forget(userId, Date.now()),
      hearStop: async (told: StopHeard) => logic.safety.hearKith(told, Date.now()).lifted,
      shownAgain: async () => {},
      sendHome: async () => {},
      // The room's own dismiss also hands units home; here it only drops the member.
      dismiss: async (actor: string, userId: string) => {
        try {
          logic.roster.leaving(actor, userId, Date.now())
          logic.forget(userId, Date.now())
          return { ok: true, value: null }
        } catch (error) {
          if (error instanceof RoomRefusal) return { ok: false, refusal: error.message }
          throw error
        }
      }
    } as unknown as GameRoomStub
    games.set(gameId, stub)
    return stub
  }
  /** The Games each account room noted, by its person. */
  const noted = new Map<string, Set<string>>()
  const notesOf = (person: string) => {
    const known = noted.get(person) ?? new Set<string>()
    noted.set(person, known)
    return known
  }
  const deps: CallDeps = {
    db,
    game,
    // The Organizer named themself `Org`; the player shows Discord's name.
    account: (person: string) =>
      ({
        unit: async () => null,
        profile: async (actor: string) =>
          actor === person && actor === ORG.person ? { displayName: 'Org', avatarUrl: null } : null,
        gamesChanged: async () => {},
        joinedGame: async (gameId: string) => {
          notesOf(person).add(gameId)
        },
        leftGame: async (gameId: string) => {
          notesOf(person).delete(gameId)
        }
      }) as never,
    bot: undefined,
    newId: () => `id-${++ids}`,
    ...over
  }
  const call = async (
    name: string,
    args: object,
    who: typeof ORG | null = ORG
  ): Promise<unknown> => {
    const answer = await gameCall(name, args, who, deps)
    // As `serveGameCall` does: a Game made gets its Kith.town side.
    await setUpAfter(deps, who, { name, args, answer })
    if (answer === null || !answer.ok) throw new Error(JSON.stringify(answer))
    return answer.value
  }
  return { db, deps, call, game, notesOf }
}

/** The bot, saying the Organiser can see the Kith table's channel and one other. */
export const KITH_BOT = {
  fetch: async () =>
    Response.json({
      servers: [
        {
          guildId: '111111111111111111',
          name: 'Union Hall',
          channels: [
            {
              channelId: '222222222222222222',
              name: 'hollow',
              categoryId: 'cat',
              categoryName: 'Campaigns'
            },
            {
              channelId: '333333333333333333',
              name: 'moved',
              categoryId: null,
              categoryName: null
            },
            {
              channelId: '444444444444444444',
              name: 'again',
              categoryId: null,
              categoryName: null
            },
            { channelId: 'c-war', name: 'war-room', categoryId: null, categoryName: null },
            { channelId: 'c-cat', name: 'other', categoryId: 'cat', categoryName: 'Campaigns' }
          ]
        }
      ]
    })
}
