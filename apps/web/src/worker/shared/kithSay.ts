/**
 * What Kith.town is told of a Game that changed before the two were linked
 * (kith.md §11): Kith had no campaign to change when it was asked, and may
 * have made one since under the old name or the old GM.
 */

import type { KithBinding } from 'kithtown/client'
import { KithError } from 'kithtown/client'
import { isKithPerson, siteGateway } from 'kithtown/kith/worker'
import type { SharedDb } from './db'
import { kithKnows } from './kithSeats'
import type { Named } from './people'
import { outwardName } from './people'

/** Kith's answers that are worth another try although under 500: too many, too slow. */
const BUSY = new Set([408, 429])

/** Whether Kith said no, rather than nothing or that it is busy. */
export const isRefused = (error: unknown): boolean =>
  error instanceof KithError && error.status < 500 && !BUSY.has(error.status)

const RETRY_MS = 2_000

/** A Game's Mediator now: `who` while they still run it, else whoever does. */
export async function mediatorNow(db: SharedDb, gameId: string, who: Named): Promise<Named | null> {
  const row = await db
    .prepare(
      `select discord_id from memberships where game_id = ?1 and mediator = 1
       order by discord_id = ?2 desc limit 1`
    )
    .bind(gameId, who.person)
    .first<{ discord_id: string }>()
  if (row === null) return null
  if (row.discord_id === who.person) return who
  return { person: row.discord_id, discordId: await outwardName(db, row.discord_id) }
}

/**
 * Whether Kith takes changes to a campaign from `name`: its GM, or its circle's owner. Asked with
 * nothing to change, since a page's `gm` is true of everybody who manages the circle. Without a
 * `campaignId`, of the campaign Kith made for the Game that is still to be linked to it.
 */
export async function runsThere(
  kith: KithBinding,
  name: string,
  about: { siteCampaignId: string; campaignId?: string }
): Promise<boolean> {
  try {
    const { outcome } = await siteGateway(kith, name).siteCampaignChanged(about)
    return outcome !== 'none'
  } catch (error) {
    if (isRefused(error)) return false
    throw error
  }
}

/** Who else runs a Game now, when they run its campaign on Kith already; null when nobody does. */
export async function handedThere(
  deps: { db: SharedDb; kith?: KithBinding | undefined },
  who: Named,
  about: { gameId: string; campaignId: string }
): Promise<Named | null> {
  const { db, kith } = deps
  const now = await mediatorNow(db, about.gameId, who)
  if (kith === undefined || now === null || now.person === who.person) return null
  if (!isKithPerson(now.discordId) || !(await kithKnows(db, now.discordId))) return null
  const there = { siteCampaignId: about.gameId, campaignId: about.campaignId }
  return (await runsThere(kith, now.discordId, there)) ? now : null
}

/**
 * Tells Kith, as `who`, whom its campaign was made for, what the Game is now:
 * its Mediator, when that is somebody else, and its name unless `only` the GM.
 * `about.name` is what it is called when its shared row may not say so yet.
 * `changed` when Kith took it; `none` when it had nothing to take or won't.
 * `unknown` when it can't take that Mediator yet: they haven't signed in there, or another game
 * site has the campaign too. Throws when Kith didn't say.
 */
export async function sayNow(
  deps: { db: SharedDb; kith?: KithBinding | undefined },
  who: Named,
  about: { gameId: string; campaignId: string | null; name?: string },
  only?: 'gm'
): Promise<'changed' | 'none' | 'unknown'> {
  const { db, kith } = deps
  if (kith === undefined) return 'none'
  /** Kith can't take the new GM, and takes nothing said with them: the name is said alone. */
  let nameAlone = false
  for (let tries = 1; ; tries++) {
    // Read each time: it may have changed again.
    const runs = await mediatorNow(db, about.gameId, who)
    const game = await db
      .prepare('select name from games where game_id = ?1')
      .bind(about.gameId)
      .first<{ name: string }>()
    if (runs === null || game === null) return 'none'
    const handed =
      !nameAlone &&
      runs.person !== who.person &&
      isKithPerson(runs.discordId) &&
      (await kithKnows(db, runs.discordId))
    if (only === 'gm' && !handed) return runs.person === who.person ? 'none' : 'unknown'
    try {
      const { outcome } = await siteGateway(kith, who.discordId).siteCampaignChanged({
        siteCampaignId: about.gameId,
        ...(about.campaignId === null ? {} : { campaignId: about.campaignId }),
        ...(only === 'gm' ? {} : { name: about.name ?? game.name }),
        ...(handed ? { gm: runs.discordId } : {})
      })
      if (handed && only !== 'gm' && (outcome === 'unknown-gm' || outcome === 'elsewhere')) {
        nameAlone = true
        continue
      }
      if (outcome === 'later') throw new Error(outcome)
      if (outcome === 'unknown-gm' || outcome === 'elsewhere') return 'unknown'
      return outcome === 'changed' ? 'changed' : 'none'
    } catch (error) {
      console.warn(`[kith] ${about.gameId} as it is now was not taken`, error)
      if (isRefused(error)) return 'none'
      if (tries >= 2) throw error
      await new Promise(resolve => setTimeout(resolve, RETRY_MS))
    }
  }
}

/**
 * A Game renamed while Kith has no campaign for it: whoever links the two says `name`. Answers
 * how to take that back.
 */
export async function oweName(
  db: SharedDb,
  gameId: string,
  name: string
): Promise<() => Promise<void>> {
  const before = await nameOwed(db, gameId)
  await db
    .prepare(
      `insert into kith_names_owed (game_id, name) values (?1, ?2)
       on conflict (game_id) do update set name = excluded.name`
    )
    .bind(gameId, name)
    .run()
  return async () => {
    if (before === null) return nameSettled(db, gameId, name)
    await db
      .prepare('update kith_names_owed set name = ?3 where game_id = ?1 and name = ?2')
      .bind(gameId, name, before)
      .run()
  }
}

/** The name Kith is owed for a Game; null when it is owed none. */
export async function nameOwed(db: SharedDb, gameId: string): Promise<string | null> {
  const row = await db
    .prepare('select name from kith_names_owed where game_id = ?1')
    .bind(gameId)
    .first<{ name: string }>()
  return row?.name ?? null
}

/** `name` said, or Kith's own taken instead. Another, given since, is owed still. */
export async function nameSettled(
  db: SharedDb,
  gameId: string,
  name: string | null
): Promise<void> {
  if (name === null) return
  await db
    .prepare('delete from kith_names_owed where game_id = ?1 and name = ?2')
    .bind(gameId, name)
    .run()
}

/** Says a name owed. False when none is, or Kith had nothing to take it: Kith's own stands. */
export async function sayNameOwed(
  deps: { db: SharedDb; kith?: KithBinding | undefined },
  who: Named,
  about: { gameId: string; campaignId: string }
): Promise<boolean> {
  const name = await nameOwed(deps.db, about.gameId)
  if (name === null) return false
  const said = await sayNow(deps, who, { ...about, name })
  await nameSettled(deps.db, about.gameId, name)
  return said === 'changed'
}
