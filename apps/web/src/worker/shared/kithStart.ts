/**
 * Starting a Campaign needs Kith.town (kith.md §12): campaigns are kept there,
 * so whoever starts one links their account first, once, and none starts while
 * Kith.town isn't answering. The page asks (`kith.start`) before it shows New
 * Campaign; the calls that make a Game check again (`startOnKith`), so no page
 * can go round it. A Game Kith itself asks for (`KithSite.provision`) is past
 * all this: it is on Kith.town already.
 *
 * A Mediator may pick a campaign they already run on Kith.town instead of a new
 * one. Kith notes the pick under the new Game's id before the Game is made, so one
 * it won't take makes nothing, and links the two just after (`KithSite.adopt`).
 */

import type { KithBinding, TablesToLink } from 'kithtown/client'
import { KithError } from 'kithtown/client'
import { siteGateway } from 'kithtown/kith/worker'
import { RoomRefusal } from '../../rooms/refusal'
import type { SharedDb } from './db'
import { isRefused } from './kithSay'
import type { Named } from './people'

/** What starting a Campaign refuses with: the player's words. */
export const START_REFUSALS = {
  away: 'Kith.town isn’t answering just now. Campaigns are kept there, so you can’t start one until it’s back. Try again soon.',
  notLinked:
    'Campaigns are kept on Kith.town: reload this page, then link your account to start one.',
  unknown:
    'You have no open Kith.town account, and Campaigns are kept there. Sign in at kith.town, then sign out here and in again to start one.',
  notFree:
    'That campaign can’t be linked: you don’t run it on Kith.town, it has ended, or it is on a game site already.',
  already:
    'That campaign was started here a moment ago, from another choice. It’s with your Campaigns.',
  unsure: 'Kith.town couldn’t link that campaign just now, so nothing was started. Try again later.'
} as const

type StartDeps = {
  db: SharedDb
  /** Kith's gateway; unbound (a test build), a Campaign starts without it. */
  kith?: KithBinding | undefined
}

/** What the page draws the dialog from. */
export type KithStart = {
  /** They linked their account already. */
  linked: boolean
  /** Kith.town isn't answering: nothing can start. */
  away: boolean
  /** The campaigns they run there that no game site has. */
  tables: TablesToLink['campaigns']
}

/** How long a pick that made nothing is offered from here, and one that made a Game answers it. */
const OFFERED_MS = 2 * 60 * 60_000

/** The campaigns they could pick, or null while Kith isn't answering. Refuses whoever has no open account there. */
async function tablesOf(
  db: SharedDb,
  kith: KithBinding,
  who: Named
): Promise<KithStart['tables'] | null> {
  try {
    const { campaigns } = await siteGateway(kith, who.discordId).tablesToLink()
    // Kith leaves out one it noted for a Game that then wasn't made, until it asks for that Game
    // (its hourly sweep): still theirs to start, for the time that takes.
    const { results } = await db
      .prepare(
        `select kith_campaign_id as "campaignId", name from kith_picks p where discord_id = ?1
           and picked_at > ?2 and not exists (select 1 from games where game_id = p.game_id) order by picked_at desc`
      )
      .bind(who.person, Date.now() - OFFERED_MS)
      .all<KithStart['tables'][number]>()
    const listed = new Set(campaigns.map(one => one.campaignId))
    return [...campaigns, ...results.filter(one => !listed.has(one.campaignId))]
  } catch (error) {
    // Kith has no account for them, or they deleted it: nothing would be kept there.
    if (error instanceof KithError && error.status === 403)
      throw new RoomRefusal(START_REFUSALS.unknown)
    console.warn('[kith] could not be asked before a Campaign', error)
    return null
  }
}

async function isLinked(db: SharedDb, who: Named): Promise<boolean> {
  const row = await db
    .prepare('select 1 as linked from kith_linked where discord_id = ?1')
    .bind(who.person)
    .first<{ linked: number }>()
  return row !== null
}

/**
 * `kith.start`: whether they may start a Campaign, and what they could link it
 * to. `link` is their press of the dialog's button, kept unless Kith is away.
 */
export async function kithStart(
  deps: StartDeps,
  who: Named,
  a: { link?: true | undefined },
  now = Date.now()
): Promise<KithStart> {
  if (deps.kith === undefined) return { linked: true, away: false, tables: [] }
  const tables = await tablesOf(deps.db, deps.kith, who)
  if (tables !== null && a.link === true)
    await deps.db
      .prepare(
        'insert into kith_linked (discord_id, linked_at) values (?1, ?2) on conflict do nothing'
      )
      .bind(who.person, now)
      .run()
  return { linked: await isLinked(deps.db, who), away: tables === null, tables: tables ?? [] }
}

/** How long a Game may take to be made once Kith has noted the pick for it. */
const MAKING_MS = 2 * 60_000

/** Whether Game `gameId` is being made just now on a picked campaign: `adopt` has Kith ask again. */
export async function beingMade(
  db: SharedDb,
  gameId: string,
  now: number = Date.now()
): Promise<boolean> {
  const row = await db
    .prepare(
      `select 1 as making from kith_picks where game_id = ?1 and picked_at > ?2
         and not exists (select 1 from games where game_id = ?1)`
    )
    .bind(gameId, now - MAKING_MS)
    .first<{ making: number }>()
  return row !== null
}

/**
 * Make a Game, once they may: linked, with Kith answering, and the campaign
 * they picked (`campaignId`) noted there as this Game's. Nothing is made before
 * that, so nothing is ever undone: tried again, it has the same id, which Kith
 * answers the same way. Kith links the Game when it is asked for its side after
 * the answer (`setUpAfter`), or by its own hourly sweep.
 */
export async function startOnKith(
  deps: StartDeps & { newId: () => string; fromKith?: true },
  who: Named,
  campaignId: string | undefined,
  make: (gameId: string) => Promise<string>
): Promise<string> {
  const { db, kith } = deps
  if (kith === undefined || deps.fromKith === true) return make(deps.newId())
  if (!(await isLinked(db, who))) throw new RoomRefusal(START_REFUSALS.notLinked)
  const made = campaignId === undefined ? null : await madeOn(db, who, campaignId)
  if (made !== null) return make(made)
  const tables = await tablesOf(db, kith, who)
  if (tables === null) throw new RoomRefusal(START_REFUSALS.away)
  if (campaignId === undefined) return make(deps.newId())
  // Pressed twice, the first may have made it while Kith was asked.
  const since = await madeOn(db, who, campaignId)
  if (since !== null) return make(since)
  const table = tables.find(one => one.campaignId === campaignId)
  if (table === undefined) throw new RoomRefusal(START_REFUSALS.notFree)
  const gameId = await pickedFor(db, who, table, deps.newId())
  const note = () =>
    siteGateway(kith, who.discordId).siteCampaign({
      siteCampaignId: gameId,
      name: nameSent(table.name),
      campaignId
    })
  try {
    // Asked again after a stumble: Kith answers the same pick the same way.
    await note().catch(error => {
      if (isRefused(error)) throw error
      return note()
    })
  } catch (error) {
    console.warn(`[kith] a campaign picked for ${gameId} was not noted`, error)
    if (!isRefused(error)) throw new RoomRefusal(START_REFUSALS.unsure)
    await db.prepare('delete from kith_picks where game_id = ?1').bind(gameId).run()
    throw new RoomRefusal(START_REFUSALS.notFree)
  }
  return make(gameId)
}

/** The Game an earlier press made on that campaign, whose answer may have got lost. */
async function madeOn(db: SharedDb, who: Named, campaignId: string): Promise<string | null> {
  const row = await db
    .prepare(
      `select game_id from kith_picks p where discord_id = ?1 and kith_campaign_id = ?2
         and picked_at > ?3 and exists (select 1 from games where game_id = p.game_id)`
    )
    .bind(who.person, campaignId, Date.now() - OFFERED_MS)
    .first<{ game_id: string }>()
  return row?.game_id ?? null
}

/** How long Kith may still hold a pick it came for before the Game was there. */
const HELD_MS = 3_000

/** A name as Kith takes one from a site, though it holds longer ones: 100 characters, none cut in two. */
const nameSent = (name: string): string =>
  name
    .trim()
    .slice(0, 100)
    .replace(/[\uD800-\uDBFF]$/, '')

/**
 * Whether Kith has linked a Game made on a pick, given a moment. It may have come
 * for it too early (`beingMade`) and held it as it was asked again: it is to be
 * asked once more then, as Kith itself comes back only at its hourly sweep.
 */
export async function linkedSoon(db: SharedDb, gameId: string): Promise<boolean> {
  await new Promise(resolve => setTimeout(resolve, HELD_MS))
  const row = await db
    .prepare('select 1 as linked from kith_links where game_id = ?1')
    .bind(gameId)
    .first<{ linked: number }>()
  return row !== null
}

/** The id of the Game to make on the campaign picked: `fresh`, or an earlier try's that made none. */
async function pickedFor(
  db: SharedDb,
  who: Named,
  { campaignId, name }: KithStart['tables'][number],
  fresh: string
): Promise<string> {
  // Made, and listed: a new one takes a new id.
  await db
    .prepare(
      `delete from kith_picks where discord_id = ?1
         and exists (select 1 from games where game_id = kith_picks.game_id)`
    )
    .bind(who.person)
    .run()
  const kept = await db
    .prepare(
      `insert into kith_picks (discord_id, kith_campaign_id, game_id, name, picked_at)
       values (?1, ?2, ?3, ?4, ?5)
       on conflict (discord_id, kith_campaign_id) do update set picked_at = excluded.picked_at
       returning game_id`
    )
    .bind(who.person, campaignId, fresh, name, Date.now())
    .first<{ game_id: string }>()
  return kept?.game_id ?? fresh
}
