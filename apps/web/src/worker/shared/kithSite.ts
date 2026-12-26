/**
 * Kith's door into salvageunion.io (ADR-070, [kith.md §6](../../../../../docs/architecture/kith.md)):
 * a Mediator who makes a table on Kith and picks Salvage Union may have it made
 * here too. Kith calls `KithSite.link` (`../kithSite.ts`, a service binding) with who
 * they are and the Kith table (`./kithLink.ts`), and gets back the Game.
 *
 * Provisioning makes, for them:
 *
 *   - their account, found by Discord id, or made as their first sign-in makes it;
 *   - a Game named for the Kith table, theirs as its Mediator, made
 *     as "New Game" makes one (`games.create`);
 *   - its link to the Kith table (`kith_links`), so the Game's Kith section
 *     shows the table at once.
 *
 * Asking twice for one Kith table answers the same Game, and two calls at once
 * make one. A Game they linked to it themselves, as its Mediator,
 * is answered as it is. A Mediator can still make a Game here alone: nothing here runs
 * unless Kith asks.
 */

import type { ProvisionInput } from 'kithtown/kith/worker'
import { adoptInput, kithNamesHere, ProvisionRefusal, provisionInput } from 'kithtown/kith/worker'
import {
  accountById,
  accountForPerson,
  accountIdOfPerson,
  personOfAccount
} from 'kithtown/worker/auth'
import type { Sql } from 'kithtown/worker/d1'
import { SITE_URL } from '../../lib/siteUrl'
import { HAND_OFF } from '../auth'
import type { SharedDb } from './db'
import type { CallDeps } from './gameCalls'
import { gameCall } from './gameCalls'
import { handedThere, sayNow } from './kithSay'
import { handLinked } from './kithSeats'
import { beingMade } from './kithStart'
import type { Named } from './people'
import { named } from './people'

/** A Game its Mediator took off Kith.town (`kith_unlinked`): Kith hears this. */
const TAKEN_OFF = 'Its Mediator took that Campaign off Kith.town'

export { ProvisionRefusal }

/** The Game made (or found) here for a Kith table. */
export type Provisioned = { gameId: string; url: string }

/**
 * Kith is trusted for the table: it asks only for a table its caller just made
 * there and runs, so the table is not read back from Kith here (as `linkKith`
 * reads it for a link made by hand on this site).
 */
/** As long as a Game's name may be. */
const MAX_NAME = 80

export type KithSiteDeps = Omit<CallDeps, 'newId'> & {
  /** The shared database as sign-in reads it. */
  sql: Sql
  newId: () => string
}

export const gameUrl = (gameId: string) => `${SITE_URL}/campaigns/${gameId}`

/** Who somebody is, as Kith last saw them: by every name Kith gives them. */
type Someone = Pick<ProvisionInput, 'discordId' | 'aliases' | 'name' | 'avatarUrl'>

/**
 * Their account, with both its names: the one any of Kith's names for
 * them signs in to (by Discord id, or tied to their Kith account), made now as
 * their first sign-in makes it if need be (`accountForPerson`).
 */
export async function accountOf(
  { sql }: Pick<KithSiteDeps, 'sql'>,
  input: Someone,
  now: number
): Promise<SomeoneHere> {
  const names = await kithNamesHere(sql, [input.discordId, ...input.aliases])
  if (names.length === 0) throw new ProvisionRefusal('Not a Kith.town account')
  const { accountId, person } = await accountForPerson(
    sql,
    names,
    { name: input.name.trim() || null, avatarUrl: input.avatarUrl },
    now,
    HAND_OFF
  )
  return named({ accountId, discordId: person })
}

/** Somebody with an account here, by both their names. */
type SomeoneHere = Named & { accountId: string }

/** Who somebody Kith names by `names` is here, or null when nobody here signs in as them. */
export async function personHere(
  { sql }: Pick<KithSiteDeps, 'sql'>,
  names: readonly string[]
): Promise<SomeoneHere | null> {
  const kith = await kithNamesHere(sql, names)
  if (kith.length === 0) return null
  const accountId = await accountIdOfPerson(sql, kith, HAND_OFF)
  const account = accountId === null ? null : await accountById(sql, accountId)
  if (account === null) return null
  const discordId = await personOfAccount(account, HAND_OFF.trusts)
  return named({ accountId: account.accountId, discordId })
}

/**
 * Every account here that one of Kith's names for somebody signs in to, first as sign-in would
 * land. One person may hold two: one tied to Kith from before they had Discord, and one Discord
 * signed in to here.
 */
export async function accountsHere(sql: Sql, names: readonly string[]): Promise<string[]> {
  const kith = await kithNamesHere(sql, names)
  if (kith.length === 0) return []
  const found = await Promise.all(
    [kith, ...kith.map(name => [name])].map(tried => accountIdOfPerson(sql, tried, HAND_OFF))
  )
  return [...new Set(found.filter(id => id !== null))]
}

/** The Game id chosen for them and the Kith table, `fresh` unless one was chosen first; marked as at work now. */
async function claimed(
  db: SharedDb,
  person: string,
  kithCampaignId: string,
  fresh: string,
  now: number
): Promise<string> {
  await db
    .prepare(
      `insert into kith_provisions (discord_id, kith_campaign_id, game_id, made_at)
       values (?1, ?2, ?3, ?4) on conflict (discord_id, kith_campaign_id)
         do update set made_at = excluded.made_at where linked_at is null`
    )
    .bind(person, kithCampaignId, fresh, now)
    .run()
  const row = await db
    .prepare('select game_id from kith_provisions where discord_id = ?1 and kith_campaign_id = ?2')
    .bind(person, kithCampaignId)
    .first<{ game_id: string }>()
  if (row === null) throw new ProvisionRefusal('The Campaign could not be made')
  return row.game_id
}

/**
 * Make the Mediator's account, Game and its Kith link here for a Kith table,
 * or find them. The Game's id is chosen once (`kith_provisions`) and making a
 * Game is a no-op for an id already made, so a call that failed partway, asked
 * again, finishes that same Game, and two calls at once make one.
 */
export async function provision(
  raw: unknown,
  deps: KithSiteDeps,
  now: number = Date.now()
): Promise<Provisioned> {
  const asked = provisionInput(raw, { game: 'Campaign', withoutDiscord: true })
  const who = await accountOf(deps, asked, now)
  // Named from here on as the rooms here name them.
  const { person } = who
  /** Whether the chosen Game is made and theirs already: then it is not made again. */
  let theirs = false
  let chosen = await deps.db
    .prepare(
      'select game_id, linked_at from kith_provisions where discord_id = ?1 and kith_campaign_id = ?2'
    )
    .bind(person, asked.kithCampaignId)
    .first<{ game_id: string; linked_at: number | null }>()
  if (chosen !== null) {
    const state = await deps.db
      .prepare(
        `select exists (select 1 from games where game_id = ?1) as made,
           exists (select 1 from memberships where game_id = ?1 and discord_id = ?2) as member,
           exists (select 1 from kith_unlinked where game_id = ?1) as off,
           exists (select 1 from kith_links where game_id = ?1 and kith_campaign_id = ?3) as here`
      )
      .bind(chosen.game_id, person, asked.kithCampaignId)
      .first<{ made: number; member: number; off: number; here: number }>()
    // Theirs but taken off Kith.town since: Kith hears so, as `adopt` tells it.
    if (state?.made && state.member && state.off) throw new ProvisionRefusal(TAKEN_OFF)
    // Made, linked and theirs: answered as it stands now, whatever they have done with it since,
    // unless it isn't linked to this table any more and they linked another of theirs instead.
    if (state?.made && state.member && chosen.linked_at !== null) {
      const own = state.here ? null : await handLinked(deps.db, person, asked.kithCampaignId)
      if (own === null) return { gameId: chosen.game_id, url: gameUrl(chosen.game_id) }
      // That one stands for the table from now on (`gameFor`), whatever they do with either.
      await deps.db
        .prepare(
          `update kith_provisions set game_id = ?4, linked_at = ?5
           where discord_id = ?1 and kith_campaign_id = ?2 and game_id = ?3`
        )
        .bind(person, asked.kithCampaignId, chosen.game_id, own, now)
        .run()
      return { gameId: own, url: gameUrl(own) }
    }
    // Made, but they left it: that one is not theirs any more, and a new one is made. The one
    // they left stays linked to the Kith table for those still in it: that link is theirs now.
    if (state?.made && !state.member) {
      // That row only: a call at the same moment may have chosen a new one already.
      await deps.db
        .prepare(
          'delete from kith_provisions where discord_id = ?1 and kith_campaign_id = ?2 and game_id = ?3'
        )
        .bind(person, asked.kithCampaignId, chosen.game_id)
        .run()
      chosen = null
    }
    // Not made or not linked yet (a call that failed partway, or one at work now): finished below.
    // Made and theirs already: never made again, since its Mediator appointment would undo
    // a handover since. (Should a first call have stopped between making the Game and
    // appointing them, they are its Mediator anyway: its creator is.)
    theirs = Boolean(state?.made && state.member)
  }
  if (!theirs) {
    // A Game they linked to the table themselves since stands in for one not made yet.
    const own = await handLinked(deps.db, person, asked.kithCampaignId)
    if (own !== null && own !== chosen?.game_id) {
      if (chosen !== null) {
        // A first call may have made that Game in its room and stopped before it was
        // published: published now, it shows in their list like any Game they made.
        await deps
          .game(chosen.game_id)
          .republish()
          .catch(() => undefined)
        await deps.db
          .prepare(
            'delete from kith_provisions where discord_id = ?1 and kith_campaign_id = ?2 and game_id = ?3'
          )
          .bind(person, asked.kithCampaignId, chosen.game_id)
          .run()
      }
      return { gameId: own, url: gameUrl(own) }
    }
  }
  const gameId = await claimed(
    deps.db,
    person,
    asked.kithCampaignId,
    chosen?.game_id ?? deps.newId(),
    now
  )

  const name = asked.campaignName.trim().slice(0, MAX_NAME)
  if (!theirs) {
    const made = await gameCall('games.create', { name }, who, {
      ...deps,
      fromKith: true,
      newId: () => gameId
    })
    if (made === null || !made.ok)
      throw new ProvisionRefusal(
        made?.ok === false ? made.refusal : 'The Campaign could not be made'
      )
  }
  // The link, unless the Game was linked since to another table or its Mediator took
  // it off Kith (`kith_unlinked`): their own choice holds.
  const current = await deps.db
    .prepare(
      `select (select kith_campaign_id from kith_links where game_id = ?1) as kith_campaign_id,
              exists (select 1 from kith_unlinked where game_id = ?1) as off`
    )
    .bind(gameId)
    .first<{ kith_campaign_id: string | null; off: number }>()
  // Taken off: Kith hears so, as `adopt` tells it, rather than a Game it can't reach.
  if (current?.off === 1) throw new ProvisionRefusal(TAKEN_OFF)
  const linked = current?.kith_campaign_id ?? null
  if (linked === null || linked === asked.kithCampaignId) {
    // An unlink landing between that read and this write still wins.
    await deps.db
      .prepare(
        `insert into kith_links (game_id, kith_campaign_id, linked_at)
         select ?1, ?2, ?3 where not exists (select 1 from kith_unlinked where game_id = ?1)
         on conflict (game_id) do nothing`
      )
      .bind(gameId, asked.kithCampaignId, now)
      .run()
  }
  await deps.db
    .prepare('update kith_provisions set linked_at = ?3 where discord_id = ?1 and game_id = ?2')
    .bind(person, gameId, now)
    .run()
  return { gameId, url: gameUrl(gameId) }
}

/**
 * Whether `?2` runs Game `?1` for Kith: its Mediator, the Game's GM, who is
 * who Kith made the table for. (A Game whose Organiser stood in for a missing
 * Mediator made that Organiser its Mediator when the role was retired:
 * migrations/0016_one_gm.sql.)
 */
const RUNS = `exists (select 1 from memberships m where m.game_id = ?1 and m.discord_id = ?2
  and m.mediator = 1)`

type Adoption = { game_id: string; kith_campaign_id: string }

/**
 * Link a Game made here alone to the Kith table Kith made for it from this
 * site's own record (Kith's back-port: [kith.md §7](../../../../../docs/architecture/kith.md)).
 * Kith asks once its Mediator first signs in to Kith, so nothing shows here
 * before they have. Only for a Game they run (`RUNS`), and never over a link
 * already made: a Game linked to another table keeps it, and Kith is told why.
 * Done once (`kith_adoptions`, one per Game and per table): asked again, it
 * answers as it stands. Its name and channel come with the copy (`./kithCopy.ts`). A Game its
 * Mediator took off Kith.town (`kith_unlinked`) is refused, which Kith keeps
 * as the row's settled answer and does not ask again.
 */
export async function adopt(
  raw: unknown,
  deps: KithSiteDeps,
  now: number = Date.now()
): Promise<Provisioned> {
  const asked = adoptInput(raw, { game: 'Campaign', withoutDiscord: true })
  const { gameId, kithCampaignId } = asked
  const adoption = () =>
    deps.db
      .prepare(
        'select game_id, kith_campaign_id from kith_adoptions where game_id = ?1 or kith_campaign_id = ?2'
      )
      .bind(gameId, kithCampaignId)
      .all<Adoption>()
      .then(rows => rows.results)
  /** The adoption standing for this Game and table, or why it can't be. */
  const standing = (rows: Adoption[]) => {
    if (rows.some(r => r.game_id !== gameId))
      throw new ProvisionRefusal('That Kith.town campaign is another Campaign’s')
    if (rows.some(r => r.kith_campaign_id !== kithCampaignId))
      throw new ProvisionRefusal('That Campaign was linked to another Kith.town campaign')
    return rows.length > 0
  }
  // Kith notes a pick before the Game is made for it: asked too soon, it asks again.
  if (await beingMade(deps.db, gameId, now))
    throw new Error('adopt: that Game is being made, ask again')
  // Taken off Kith.town by its Mediator: it stays off.
  const off = await deps.db
    .prepare('select 1 as off from kith_unlinked where game_id = ?1')
    .bind(gameId)
    .first<{ off: number }>()
  if (off !== null) throw new ProvisionRefusal(TAKEN_OFF)
  // Who runs the Game, as the rooms here name them (Kith's name for them may differ:
  // a Discord attached on Kith since). Nobody here signs in as them: they run nothing.
  const kith = await kithNamesHere(deps.sql, [asked.discordId, ...asked.aliases])
  if (kith.length === 0) throw new ProvisionRefusal('Not a Kith.town account')
  const name = kith[0] as string
  const who = (await personHere(deps, kith)) ?? { discordId: name, person: name }
  const before = await adoption()
  // Answered as it stands, so an unlink since holds.
  if (!standing(before)) {
    const linked = await deps.db
      .prepare('select kith_campaign_id from kith_links where game_id = ?1')
      .bind(gameId)
      .first<{ kith_campaign_id: string }>()
    if (linked !== null && linked.kith_campaign_id !== kithCampaignId)
      throw new ProvisionRefusal('That Campaign is linked to another Kith.town campaign')
    // Claimed and linked in one batch, both only while they run it and it has no other
    // link: a Game ending at the same moment (its rows gone in one batch too) leaves neither.
    await deps.db.batch([
      deps.db
        .prepare(
          `insert into kith_adoptions (game_id, kith_campaign_id, discord_id, adopted_at, bound)
           select ?1, ?3, ?2, ?4, 1 where ${RUNS}
             and not exists (select 1 from kith_links where game_id = ?1 and kith_campaign_id != ?3)
             and not exists (select 1 from kith_unlinked where game_id = ?1)
           on conflict do nothing`
        )
        .bind(gameId, who.person, kithCampaignId, now),
      deps.db
        .prepare(
          `insert into kith_links (game_id, kith_campaign_id, linked_at)
           select ?1, ?3, ?4 where ${RUNS}
             and exists (select 1 from kith_adoptions where game_id = ?1 and kith_campaign_id = ?3)
             and not exists (select 1 from kith_unlinked where game_id = ?1)
           on conflict (game_id) do nothing`
        )
        .bind(gameId, who.person, kithCampaignId, now)
    ])
    const claimed = await adoption()
    if (!standing(claimed)) {
      // Handed over before Kith's campaign could be: handed over there now, and Kith asks again as
      // its new GM. An error, not a refusal, which Kith would keep.
      const about = { gameId, campaignId: kithCampaignId }
      const told = await sayNow(deps, who, about, 'gm')
      if (told === 'changed') throw new Error('adopt: handed over, ask again as its new GM')
      // Run there by the same new GM already (made so on Kith, say): linked as theirs.
      const now = await handedThere(deps, who, about)
      if (now !== null) return adopt({ gameId, kithCampaignId, discordId: now.discordId }, deps)
      // Asked again, until Kith can: they sign in there, or it leaves the other game site.
      if (told === 'unknown') throw new Error("adopt: Kith can't take its new GM yet")
      throw new ProvisionRefusal('They no longer run that Campaign')
    }
  }
  return { gameId, url: gameUrl(gameId) }
}
