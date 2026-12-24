/**
 * Linking a Game here to Kith.town's campaign (docs/architecture/kith.md §11). Kith is told what
 * this site has of it, its address and players, seats whoever it lacks, once, and answers the
 * first copy (`./kithCopy.ts`). Asked from here once a Mediator starts one, or changes one
 * linked before copies (`linkUp`), and by Kith for one started there, or made here alone or
 * linked before copies (`link`).
 */

import type { KithBinding, SiteCampaignBody } from 'kithtown/client'
import { askKithChange, isKithPerson, linkAskOf, siteGateway } from 'kithtown/kith/worker'
import { reportError } from '../errorReports'
import type { SharedDb } from './db'
import { memberAccountNames } from './games'
import type { CopyDeps } from './kithCopy'
import { heldCopy, takeCopy } from './kithCopy'
import { isRefused } from './kithSay'
import { gameFor, kithKnows } from './kithSeats'
import type { KithSiteDeps } from './kithSite'
import { adopt, gameUrl, ProvisionRefusal, provision } from './kithSite'
import { outwardName } from './people'

type Side = NonNullable<SiteCampaignBody['site']>

/** What this site has of a Game: its page, and the players Kith can name. It takes any number. */
async function sideOf(db: SharedDb, gameId: string): Promise<Side> {
  const { results } = await db
    .prepare('select discord_id as person from memberships where game_id = ?1 and mediator = 0')
    .bind(gameId)
    .all<{ person: string }>()
  const names = new Map((await memberAccountNames(db, gameId)).map(one => [one.person, one.name]))
  const players: Side['players'][number][] = []
  for (const { person } of results) {
    const kithName = await outwardName(db, person)
    if (!isKithPerson(kithName) || !(await kithKnows(db, kithName))) continue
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
  const { siteCampaignId, kithCampaignId, gm, names } = ask
  const [discordId = '', ...aliases] = names
  const person = { discordId, aliases, kithCampaignId }
  const made = async (): Promise<string> => {
    if (siteCampaignId !== undefined)
      return (await adopt({ ...person, gameId: siteCampaignId }, deps)).gameId
    const linked = await gameFor(deps.db, kithCampaignId)
    if (linked === 'ambiguous')
      throw new ProvisionRefusal('More than one Campaign here is linked to that Kith.town campaign')
    if (linked !== null) return linked.gameId
    const { name, avatarUrl } = gm
    return (await provision({ ...person, name, avatarUrl, campaignName: ask.name }, deps)).gameId
  }
  const gameId = await made()
  return {
    siteCampaignId: gameId,
    name: (await nameOf(deps.db, gameId)) ?? ask.name,
    ...(await sideOf(deps.db, gameId))
  }
}

/** How long a new Game's link waits before its one retry. */
const RETRY_MS = 3_000

type Linking = {
  name: string
  linked: string | null
  mediator: string | null
  off: number
}

const linking = (db: SharedDb, gameId: string) =>
  db
    .prepare(
      `select g.name, l.kith_campaign_id as linked, m.discord_id as mediator,
         exists (select 1 from kith_unlinked u where u.game_id = g.game_id) as off
       from games g left join kith_links l on l.game_id = g.game_id
       left join memberships m on m.game_id = g.game_id and m.mediator = 1
       where g.game_id = ?1 limit 1`
    )
    .bind(gameId)
    .first<Linking>()

/**
 * Link Game `gameId` as its Mediator, unless Kith's copy of it is here already. `linked`, it has
 * its copy; `alone`, it is this site's own for now (a Mediator Kith doesn't have, or Kith won't
 * link it); `away`, Kith could not say. Kith links one whose Mediator has never signed in there
 * itself, once they do. `pick` is the campaign its Mediator picked for it (`./kithStart.ts`).
 * Never throws.
 */
export async function linkUp(
  deps: CopyDeps,
  gameId: string,
  { pick, retry = RETRY_MS }: { pick?: string | undefined; retry?: number | null } = {}
): Promise<'linked' | 'alone' | 'away'> {
  const { db, kith } = deps
  if (kith === undefined) return 'away'
  let failed: unknown
  let wanted = pick
  for (const pause of retry === null ? [0] : [0, retry]) {
    if (pause > 0) await new Promise(resolve => setTimeout(resolve, pause))
    try {
      // Read again each time: it may have been renamed, deleted or linked since.
      const row = await linking(db, gameId)
      if (row === null || row.off === 1 || row.mediator === null) return 'alone'
      if ((await heldCopy(db, gameId)) !== null) return 'linked'
      const gm = await outwardName(db, row.mediator)
      if (!isKithPerson(gm) || !(await kithKnows(db, gm))) return 'alone'
      const picked = row.linked ?? wanted
      const { campaignId, copy } = await siteGateway(kith, gm).siteCampaign({
        siteCampaignId: gameId,
        name: row.name,
        ...(picked === undefined ? {} : { campaignId: picked }),
        site: await sideOf(db, gameId)
      })
      if (copy === undefined) {
        // Made there, and waiting for its GM to sign in: deleted here meanwhile, it goes too.
        if ((await linking(db, gameId)) === null) await tellGone(kith, gm, campaignId)
        return 'alone'
      }
      // Renamed here while Kith was answering, before there was anything to rename there.
      const typed = (await nameOf(db, gameId)) ?? row.name
      if ('gone' in (await takeCopy(deps, copy))) {
        // Deleted here while Kith was answering.
        const undone = await askKithChange(kith, gm, copy.link, { change: 'delete' })
        if (!undone.ok) console.warn('[kith] a deleted Campaign stays there', undone.why)
        return 'alone'
      }
      if (picked === undefined && typed !== row.name) {
        const renamed = await askKithChange(kith, gm, copy.link, { change: 'rename', name: typed })
        if (renamed.ok && renamed.copy) await takeCopy(deps, renamed.copy)
      }
      return 'linked'
    } catch (error) {
      console.warn(`[kith] ${gameId} was not linked`, error)
      // Refused, asking the same again changes nothing. A pick Kith no longer links (it ended,
      // say) is let go, and Kith makes one, as for any other.
      if (isRefused(error) && wanted === undefined) return 'alone'
      if (isRefused(error)) wanted = undefined
      failed = error
    }
  }
  if (retry !== null) reportError(failed, { where: 'kith.setup', gameId })
  return 'away'
}

async function tellGone(kith: KithBinding, person: string, campaignId: string): Promise<void> {
  await siteGateway(kith, person)
    .siteCampaignGone(campaignId)
    .catch(error => console.warn('[kith] was not told of a deleted Campaign', campaignId, error))
}
