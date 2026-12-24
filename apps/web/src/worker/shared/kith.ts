/**
 * A Game run on Kith (ADR-070): the Kith campaign its Mediator linked it to,
 * read through Kith's gateway (`KITH`, a service binding) as whoever is
 * looking. Kith keeps that table's schedule, answers and recaps; the Game
 * keeps its seats, crew and play. Unbound, unreachable or answering nothing,
 * Kith shows nothing and the Game plays on.
 *
 *   - `kith.table` `{gameId}`: the Kith table as the viewer sees it there, or
 *     null.
 *   - `kith.character` `{gameId}`: a player's pilot goes on their seat there
 *     (its name, and its sheet's address when shared), asked by the page after
 *     it draws the table.
 *   - `kith.answer` `{gameId, sessionId, intent}`: in, maybe or out for the
 *     Kith table's next session.
 *   - `kith.safety` is `./kithSafety.ts`.
 *
 * A new Game gets its Kith.town side on its own (`setUpAfter`).
 */

import type { BotRelay } from 'game-domain/botWire'
import { mayBindChannel } from 'game-domain/games/discord'
import type { KithBinding, KithClient, ManagedTable } from 'kithtown/client'
import type { KithIntent } from 'kithtown/kith/worker'
import { answerKithSession, KithRefusal, readKithTable, siteGateway } from 'kithtown/kith/worker'
import type { GameActAnswer } from '../../rooms/game/acts'
import { RoomRefusal } from '../../rooms/refusal'
import type { SharedDb } from './db'
import { membershipOf } from './games'
import { followKithChannel } from './kithChannel'
import type { CopyDeps } from './kithCopy'
import { linkUp } from './kithLink'
import { later } from './later'
import type { Named } from './people'

/** What hiding, or answering, refuses with: the player's words. */
const KITH_REFUSALS = {
  notALink:
    'That is not a Kith.town campaign’s address: copy it from the campaign’s page on kith.town.',
  unreachable: 'Kith.town can’t be reached just now: try again in a moment.',
  notFound: 'Kith.town has no such campaign you can see.',
  notYours: 'Only someone who runs that campaign on Kith.town can link this Campaign to it.',
  notLinked: 'This Campaign is not linked to a Kith.town campaign.',
  notNext: 'That is not the Kith.town campaign’s next session.',
  notInGame: 'That Campaign could not be found, or you are not in it.'
} as const

export type { KithIntent }

/** What these calls reach: the shared database, a Game's room, and Kith. */
export type KithDeps = {
  db: SharedDb
  game(gameId: string): {
    act(actor: string, name: 'units' | 'membership', args: never): Promise<GameActAnswer<unknown>>
    tellKith(person: string): Promise<unknown>
  }
  /** Kith's gateway (`cloudflare.config.ts` `KITH`); unbound, a Game plays on without Kith. */
  kith: KithBinding | undefined
  /** The bot's relay, which says what channels the Mediator can see. */
  bot: BotRelay | undefined
  /** Work to finish after the answer (`waitUntil`); unset, it is awaited. */
  waitUntil?: ((work: Promise<unknown>) => void) | undefined
}

/** Kith.town is asked as `discordId`; the Game's rows and room know them as `person` (`./people.ts`). */
type Caller = Named

/** Kith's gateway as these calls ask it, as `viewer`: a call that outlasts the kit's timeout fails. */
const gateway = (kith: KithBinding, viewer: string): KithClient => siteGateway(kith, viewer)

/** A kit refusal in this site's words, as the player reads it. */
export function refusalOf(error: unknown): never {
  if (!(error instanceof KithRefusal)) throw error
  if (error.code === 'kith') throw new RoomRefusal(error.message)
  throw new RoomRefusal(KITH_REFUSALS[error.code])
}

/** The Kith campaign a Game is linked to, or null. */
export async function kithLinkOf(db: SharedDb, gameId: string): Promise<string | null> {
  const row = await db
    .prepare('select kith_campaign_id from kith_links where game_id = ?1')
    .bind(gameId)
    .first<{ kith_campaign_id: string }>()
  return row?.kith_campaign_id ?? null
}

export async function member(db: SharedDb, gameId: string, who: Caller) {
  const found = await membershipOf(db, gameId, who.person)
  if (found === null) throw new RoomRefusal(KITH_REFUSALS.notInGame)
  return found
}

/**
 * A Game's Kith side as its page draws it: the Kith campaign it is linked to
 * (null when none), and that table as the viewer sees it there (null when
 * unlinked, when Kith is away, or when it won't show it to this viewer, which
 * `managedTable` does not tell apart).
 */
/**
 * `off`: its Mediator took the Game off Kith.town (`kith_unlinked`), for good,
 * as the page once allowed.
 */
export type KithSide = {
  campaignId: string | null
  table: ManagedTable | null
  off?: true
  /** Why there is no table to show: not on Kith.town yet, not answering, or not shown to them. */
  why?: 'setup' | 'away' | 'unseated'
}

/** `kith.table`: the Kith table the Game is linked to, as the viewer sees it there. */
export async function kithTable(
  deps: KithDeps,
  who: Caller,
  a: { gameId: string }
): Promise<KithSide> {
  const seat = await member(deps.db, a.gameId, who)
  const campaignId = await kithLinkOf(deps.db, a.gameId)
  if (campaignId === null) {
    const off = await deps.db
      .prepare('select 1 as off from kith_unlinked where game_id = ?1')
      .bind(a.gameId)
      .first<{ off: number }>()
    return off === null
      ? { campaignId, table: null, why: 'setup' }
      : { campaignId, table: null, off: true }
  }
  if (deps.kith === undefined) return { campaignId, table: null, why: 'away' }
  const got = await readKithTable(gateway(deps.kith, who.discordId), campaignId)
  if (got === 'away') return { campaignId, table: null, why: 'away' }
  if (got === 'refused') return { campaignId, table: null, why: 'unseated' }
  if (mayBindChannel(seat)) await later(deps, followKithChannel(deps, who, a.gameId, got))
  return { campaignId, table: got }
}

/**
 * `kith.character`: the Game's room says the viewer's pilot on their seat at its
 * Kith table again, should its own word of a change have missed. The page asks
 * after it draws the table, so the read never waits on it.
 */
export async function kithCharacter(
  deps: KithDeps,
  who: Caller,
  a: { gameId: string }
): Promise<null> {
  await member(deps.db, a.gameId, who)
  const linked = (await kithLinkOf(deps.db, a.gameId)) !== null
  if (linked && deps.kith !== undefined) await sayPilot(deps, who, a.gameId)
  return null
}

/** Best effort: the page is the same without it. */
async function sayPilot(deps: KithDeps, who: Caller, gameId: string): Promise<void> {
  await deps
    .game(gameId)
    .tellKith(who.person)
    .catch(error => console.warn('[kith] putting a pilot on its Kith seat failed', error))
}

/** `kith.answer`: in, maybe or out for the Kith table's next session; the table again. */
export async function answerKith(
  deps: KithDeps,
  who: Caller,
  a: { gameId: string; sessionId: string; intent: KithIntent }
): Promise<KithSide> {
  await member(deps.db, a.gameId, who)
  const campaignId = await kithLinkOf(deps.db, a.gameId)
  const table = await answerKithSession(
    deps.kith,
    who.discordId,
    campaignId,
    a.sessionId,
    a.intent
  ).catch(refusalOf)
  return { campaignId, table }
}

/** The calls that make a Game here. */
const NEW_GAME = new Set(['games.create', 'templates.createGame'])

/**
 * After a Games call's answer (`serveGameCall`): a Game it made gets its Kith.town campaign
 * (`linkUp`), finished after the answer where the Worker can (`later`). Not one its Mediator
 * took off Kith.town. A Game never fails for Kith.
 */
export function setUpAfter(
  deps: CopyDeps,
  who: Caller | null,
  call: { name: string; args: unknown; answer: { ok: boolean; value?: unknown } | null }
): void | Promise<void> {
  const { name, args, answer } = call
  if (deps.kith === undefined || who === null) return
  if (!NEW_GAME.has(name) || answer?.ok !== true || typeof answer.value !== 'string') return
  const { campaignId } = (args ?? {}) as { campaignId?: unknown }
  // The campaign they picked again (`startOnKith`): Kith may have let go of it meanwhile.
  const pick = typeof campaignId === 'string' ? { pick: campaignId } : {}
  return later(deps, linkUp(deps, answer.value, pick))
}
