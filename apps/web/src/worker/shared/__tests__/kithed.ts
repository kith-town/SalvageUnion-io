import type { CampaignCopy, CampaignPerson } from 'kithtown/client'
import { fakeKith } from 'kithtown/client/testing'
import { d1Sql } from 'kithtown/worker/d1'
import type { Caller } from '../gameCalls'
import { gameCall } from '../gameCalls'
import type { CopyDeps } from '../kithCopy'
import { takeCopy } from '../kithCopy'
import { signedIn } from './d1'
import { world as gameWorld, KITH_BOT } from './gameWorld'

/**
 * A Game linked to the fake Kith.town, over the real room logic and shared database: people are
 * named by their account ids, as they are in production, and copies are taken as Kith sends them.
 */

/** Somebody signed in, with a Discord id. */
export const who = (n: string, discordId: string): Caller => ({
  accountId: `acct-${n}`,
  person: `acct-${n}`,
  discordId
})
export const GM = who('gm', '111111111111111111')
export const RAE = who('rae', '222222222222222222')
export const KIT = who('kit', '333333333333333333')
/** Signed in with an email address: Kith.town has no name for them. */
export const LOCAL: Caller = {
  accountId: 'acct-local',
  person: 'acct-local',
  discordId: 'account:acct-local'
}

/** A Kith.town channel the bot says the Mediator can see. */
export const CHANNEL = { guildId: '111111111111111111', channelId: '222222222222222222' }

/** Somebody as a copy names them, by their Discord id or `account:<id>`. */
export const person = (id: string, more: Partial<CampaignPerson> = {}): CampaignPerson => ({
  person: `p${id}`,
  ...(id.startsWith('account:') ? { accountId: id.slice(8) } : { discordId: id }),
  name: `Player ${id}`,
  avatarUrl: null,
  ...more
})

/** GM, Rae and Kit have accounts; no Game is made yet. */
export function world() {
  const kith = fakeKith({ gm: GM.discordId, players: [] })
  const w = gameWorld({ kith: kith.binding, bot: KITH_BOT as never })
  /** They sign in with Discord, and link their Kith.town account. */
  const signUp = ({ accountId, discordId }: Caller) => {
    signedIn(w.db, { accountId, discordId, name: accountId.slice(5) })
    w.db.sqlite
      .query('insert into kith_linked (discord_id, linked_at) values (?, 0)')
      .run(accountId)
  }
  for (const one of [GM, RAE, KIT]) signUp(one)
  w.db.sqlite.exec(
    `insert into accounts (account_id, discord_id, name, created_at, updated_at)
     values ('${LOCAL.accountId}', null, 'local', 0, 0)`
  )
  const deps: CopyDeps = w.deps
  /** A call as its caller sees it answered, the refusal's words included. */
  const ask = async (as: Caller, name: string, args: object): Promise<unknown> => {
    const answer = await gameCall(name, args, as, w.deps)
    if (answer === null) throw new Error(`no call ${name}`)
    return answer.ok ? answer.value : { refused: answer.refusal }
  }
  /** What the Game has: who runs it and plays in it by the shared rows, and by its room. */
  const here = async (gameId: string) => {
    const game = await w.db
      .prepare('select name from games where game_id = ?1')
      .bind(gameId)
      .first<{ name: string }>()
    if (game === null) return null
    const { results } = await w.db
      .prepare(
        'select discord_id as id, mediator from memberships where game_id = ?1 order by discord_id'
      )
      .bind(gameId)
      .all<{ id: string; mediator: number }>()
    const gm = results.find(row => row.mediator === 1)?.id ?? ''
    const room = await w.game(gameId).act(gm, 'members', undefined as never)
    const members = room.ok ? room.value : []
    return {
      name: game.name,
      gm,
      players: results.filter(row => row.mediator === 0).map(row => row.id),
      room: {
        gm: members.find(m => m.mediator)?.userId,
        players: members
          .filter(m => !m.mediator)
          .map(m => m.userId)
          .sort()
      }
    }
  }
  /** Kith sends the campaign as it is now, `more` changed on it since. */
  const send = (more: Partial<CampaignCopy> = {}) => {
    if (kith.state.copy === null) throw new Error('not linked')
    kith.state.copy = { ...kith.state.copy, number: kith.state.copy.number + 1, ...more }
    return takeCopy(deps, kith.state.copy)
  }
  const siteDeps = { ...w.deps, sql: d1Sql(w.db as never) }
  return { ...w, deps, siteDeps, kith, signUp, ask, here, send }
}

/** The GM's Game, linked as it was made. */
export async function linked(players: CampaignPerson[] = []) {
  const w = world()
  const gameId = (await w.call('games.create', { name: 'Marlowe' }, GM)) as string
  if (players.length > 0) await w.send({ players })
  const copy = w.kith.state.copy
  if (copy === null) throw new Error('not linked')
  return { ...w, gameId, copy }
}
