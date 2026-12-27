/**
 * Linking a Game here to Kith.town's campaign (docs/architecture/kith.md §11). Kith is told what
 * this site has of it, its address and players, seats whoever it lacks, once, and answers the
 * first copy (`./kithCopy.ts`). Asked from here once a Mediator starts one, or changes one
 * linked before copies (`linkUp`), and by Kith for one started there, or made here alone or
 * linked before copies (`link`).
 */

import type { KeptCampaigns, SiteSide } from 'kithtown/kith/worker'
import { linkAskOf, linkOnKith } from 'kithtown/kith/worker'
import { d1Sql } from 'kithtown/worker/d1'
import type { SharedDb } from './db'
import { memberAccountNames } from './games'
import { kithLinkOf } from './kith'
import type { CopyDeps } from './kithCopy'
import { heldCopy, settle, takeCopy, unlink } from './kithCopy'
import { gameFor, kithKnows } from './kithSeats'
import type { KithSiteDeps } from './kithSite'
import { adopt, gameUrl, ProvisionRefusal, provision } from './kithSite'
import { outwardName } from './people'

/** What this site has of a Game: its page, and the players Kith can name. It takes any number. */
async function sideOf(db: SharedDb, gameId: string): Promise<SiteSide> {
  const { results } = await db
    .prepare('select discord_id as person from memberships where game_id = ?1 and mediator = 0')
    .bind(gameId)
    .all<{ person: string }>()
  const names = new Map((await memberAccountNames(db, gameId)).map(one => [one.person, one.name]))
  const players: SiteSide['players'][number][] = []
  for (const { person } of results) {
    const kithName = await outwardName(db, person)
    if (!(await kithKnows(db, kithName))) continue
    const name = names.get(person)?.trim()
    players.push({ person: kithName, ...(name ? { name } : {}) })
  }
  return { url: gameUrl(gameId), takes: null, players }
}

const nameOf = async (db: SharedDb, gameId: string): Promise<string | undefined> =>
  (
    await db
      .prepare('select name from games where game_id = ?1')
      .bind(gameId)
      .first<{ name: string }>()
  )?.name.trim()

/**
 * `KithSite.link`: link the Game named, or the one linked already, or make one for this GM, and
 * say what is here. Refusals are words for the GM, as `adopt`'s and `provision`'s.
 */
export async function link(deps: KithSiteDeps, raw: unknown) {
  const ask = linkAskOf(raw)
  if (ask === null) throw new ProvisionRefusal('Not a Kith.town campaign')
  const { siteCampaignId, kithCampaignId, names } = ask
  const made = async (): Promise<string> => {
    if (siteCampaignId !== undefined)
      return (await adopt({ names, kithCampaignId, gameId: siteCampaignId }, deps)).gameId
    const linked = await gameFor(deps.db, kithCampaignId)
    if (linked === 'ambiguous')
      throw new ProvisionRefusal('More than one Campaign here is linked to that Kith.town campaign')
    if (linked !== null) return linked.gameId
    return (await provision(ask, deps)).gameId
  }
  const gameId = await made()
  return {
    siteCampaignId: gameId,
    name: (await nameOf(deps.db, gameId)) ?? ask.name,
    ...(await sideOf(deps.db, gameId))
  }
}

/**
 * How the Games here are kept as copies of Kith's campaigns, for the steps every game site
 * shares (`linkOnKith`, `changeOnKith` and `checkKithCopies` of `kithtown/kith/worker`).
 */
export function keptGames(deps: CopyDeps): KeptCampaigns {
  const { db } = deps
  return {
    sql: d1Sql(db as never),
    async all() {
      const { results } = await db
        // In no order, so a night that can't reach them all misses others the next.
        .prepare('select game_id from kith_links order by random()')
        .all<{ game_id: string }>()
      return results.map(row => row.game_id)
    },
    linkOf: gameId => kithLinkOf(db, gameId),
    held: gameId => heldCopy(db, gameId),
    take: copy => takeCopy(deps, copy),
    settle: gameId => settle(deps, gameId),
    letGo: gameId => unlink(deps, gameId),
    async toLink(gameId) {
      const row = await db
        .prepare(
          `select g.name, l.kith_campaign_id as linked, m.discord_id as mediator,
             exists (select 1 from kith_unlinked u where u.game_id = g.game_id) as off
           from games g left join kith_links l on l.game_id = g.game_id
           left join memberships m on m.game_id = g.game_id and m.mediator = 1
           where g.game_id = ?1 limit 1`
        )
        .bind(gameId)
        .first<{ name: string; linked: string | null; mediator: string | null; off: number }>()
      if (row === null || row.off === 1 || row.mediator === null) return null
      return {
        siteCampaignId: gameId,
        name: row.name,
        gm: await outwardName(db, row.mediator),
        linked: row.linked,
        picked: null,
        site: await sideOf(db, gameId)
      }
    },
    // Kith asks for it by its own record, so there is nothing to note.
    waits: async gameId => (await nameOf(db, gameId)) !== undefined
  }
}

/** Link Game `gameId` as its Mediator, on the campaign they picked (`pick`) or a new one. Never throws. */
export const linkUp = (
  deps: CopyDeps,
  gameId: string,
  options?: { pick?: string | undefined; retry?: number | null }
) => linkOnKith(deps.kith, keptGames(deps), gameId, options)
