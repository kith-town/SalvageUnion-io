/**
 * A Game run on Kith (ADR-070): the Kith campaign its Mediator linked it to,
 * read through Kith's gateway (`KITH`, a service binding) as whoever is
 * looking. Kith keeps that table's schedule, answers and recaps; the Game
 * keeps its seats, crew and play. Unbound, unreachable or answering nothing,
 * Kith shows nothing and the Game plays on.
 *
 *   - `kith.table` `{gameId}`: the Kith table as the viewer sees it there, or
 *     null.
 *   - `kith.answer` `{gameId, sessionId, intent}`: in, maybe or out for the
 *     Kith table's next session.
 *   - `kith.safety` is `./kithSafety.ts`.
 *
 * A new Game gets its Kith.town side on its own (`setUpAfter`).
 */

import { mayBindChannel } from 'game-domain/games/discord'
import type { KithBinding, KithClient, ManagedTable } from 'kithtown/client'
import type { KithIntent } from 'kithtown/kith/worker'
import { answerKithSession, KithRefusal, readKithTable, siteGateway } from 'kithtown/kith/worker'
import { RoomRefusal } from '../../rooms/refusal'
import type { SharedDb } from './db'
import { membershipOf } from './games'
import type { KithGamesDeps } from './kithGames'
import { kithOf } from './kithGames'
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
    .prepare('select kith_campaign_id from kith_campaigns where id = ?1')
    .bind(gameId)
    .first<{ kith_campaign_id: string | null }>()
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
 * `off`: its Mediator took the Game off Kith.town (`taken_off`), for good,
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
  deps: KithGamesDeps,
  who: Caller,
  a: { gameId: string }
): Promise<KithSide> {
  const [seat, campaignId] = await Promise.all([
    member(deps.db, a.gameId, who),
    kithLinkOf(deps.db, a.gameId)
  ])
  if (campaignId === null) {
    const off = await deps.db
      .prepare('select 1 as off from kith_campaigns where id = ?1 and taken_off is not null')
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
  if (mayBindChannel(seat)) await later(deps, followChannel(deps, a.gameId))
  return { campaignId, table: got }
}

/** The channel its copy names: another Campaign may have let go of it since. */
async function followChannel(deps: KithGamesDeps, gameId: string): Promise<void> {
  const campaigns = kithOf(deps)
  const held = await campaigns.held(gameId)
  if (held !== null) await campaigns.channel(gameId, held.copy.channel)
}

/** `kith.answer`: in, maybe or out for the Kith table's next session; the table again. */
export async function answerKith(
  deps: KithGamesDeps,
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
 * (`KithCampaigns.link`), finished after the answer where the Worker can (`later`). Not one its Mediator
 * took off Kith.town. A Game never fails for Kith.
 */
export function setUpAfter(
  deps: KithGamesDeps,
  who: Caller | null,
  call: { name: string; args: unknown; answer: { ok: boolean; value?: unknown } | null }
): void | Promise<void> {
  const { name, args, answer } = call
  if (deps.kith === undefined || who === null) return
  if (!NEW_GAME.has(name) || answer?.ok !== true || typeof answer.value !== 'string') return
  const { campaignId } = (args ?? {}) as { campaignId?: unknown }
  // The campaign they picked again (`startOnKith`): Kith may have let go of it meanwhile.
  const pick = typeof campaignId === 'string' ? { pick: campaignId } : {}
  return later(
    deps,
    kithOf(deps)
      .link(answer.value, pick)
      .then(() => undefined)
  )
}
