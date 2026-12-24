/**
 * Games that come and go with Kith.town (kith.md §9). Deleting a Kith.town
 * account hides the campaigns only that person runs, there and here, until
 * they sign in to Kith.town again (`KithSite.shown`); every player's own
 * pilots and mechs wait in their Builder meanwhile.
 */

import { shownOf } from 'kithtown/kith/worker'
import { reportError } from '../errorReports'
import type { GameRoomStub } from '../roomStubs'
import type { SharedDb } from './db'
import type { CallDeps } from './gameCalls'
import { bringBack } from './rejoin'

const AWAY = 'That Campaign is hidden with its Kith.town campaign'

/** The calls that move a unit into the Game they name: hidden meanwhile, `broughtIn`. */
export const BRINGS_IN: ReadonlySet<string> = new Set(['entities.move'])

/** SQL: the Game whose id is `column` is not hidden with its Kith.town campaign. */
export const notAway = (column: string): string =>
  `not exists (select 1 from kith_links kl join kith_away ka on ka.kith_campaign_id = kl.kith_campaign_id
     where kl.game_id = ${column})`

/** Whether a Game is hidden with its Kith.town campaign just now. */
export async function isAway(db: SharedDb, gameId: string): Promise<boolean> {
  const row = await db
    .prepare(`select ${notAway('?1')} as shows`)
    .bind(gameId)
    .first<{ shows: number }>()
  return row?.shows === 0
}

/** What a call about a hidden Game answers; null when it may go on. */
export async function awayAnswer(db: SharedDb, name: string, gameId: string | null | undefined) {
  // Deleting one may go on, as one half deleted must.
  if (!gameId || name === 'games.destroy' || !(await isAway(db, gameId))) return null
  if (name === 'games.get') return { ok: true as const, value: null }
  return { ok: false as const, refusal: AWAY }
}

/**
 * Every Game this player is in, and whether it is hidden, in one read: one in
 * neither half ended, or removed them.
 */
export async function membershipsOf(
  db: SharedDb,
  person: string
): Promise<{ gameId: string; mediator: boolean; hidden: boolean }[]> {
  const { results } = await db
    .prepare(
      `select m.game_id, m.mediator, ${notAway('m.game_id')} as shows from memberships m
       where m.discord_id = ?1`
    )
    .bind(person)
    .all<{ game_id: string; mediator: number; shows: number }>()
  return results.map(row => ({
    gameId: row.game_id,
    mediator: row.mediator === 1,
    hidden: row.shows === 0
  }))
}

/** Game `gameId` was just linked: hidden meanwhile, what it holds goes home as the rest did (`shown`). */
export async function closeIfAway(
  deps: Pick<CallDeps, 'db' | 'game'>,
  gameId: string
): Promise<void> {
  if (await isAway(deps.db, gameId)) await deps.game(gameId).sendHome()
}

/** The same for every Game linked to a Kith campaign. */
export async function closeAllAway(
  deps: Pick<CallDeps, 'db' | 'game'>,
  kithCampaignId: string
): Promise<void> {
  const { results } = await deps.db
    .prepare(
      `select l.game_id from kith_links l join kith_away a on a.kith_campaign_id = l.kith_campaign_id
       where l.kith_campaign_id = ?1`
    )
    .bind(kithCampaignId)
    .all<{ game_id: string }>()
  for (const { game_id } of results) await deps.game(game_id).sendHome()
}

/**
 * The same after a player's own call brought a unit into it. What they did
 * stands either way, so a miss is reported, not thrown: the unit waits in the
 * room and is theirs again when the Game shows.
 */
export async function broughtIn(
  deps: Pick<CallDeps, 'db' | 'game'>,
  gameId: string
): Promise<void> {
  await closeIfAway(deps, gameId).catch(error => reportError(error, { where: 'kith.away', gameId }))
}

/**
 * Kith's word on a campaign. Hidden: its Games' doors close first, then each
 * room hands its members' units home and closes. Shown: the units go back
 * first, then the doors open. Kith asks until this answers, and either half
 * done again finishes what the last try left.
 */
export async function shown(
  raw: unknown,
  deps: Pick<CallDeps, 'db' | 'game' | 'account' | 'newId'>,
  now: number = Date.now()
): Promise<{ ok: true }> {
  const input = shownOf(raw)
  if (input === null) throw new Error('not a Kith.town campaign')
  const { kithCampaignId } = input
  const linked = async () => {
    const { results } = await deps.db
      .prepare('select game_id from kith_links where kith_campaign_id = ?1')
      .bind(kithCampaignId)
      .all<{ game_id: string }>()
    return results.map(row => row.game_id)
  }
  if (!input.shown) {
    // A later time than any before, so a showing still under way leaves it standing.
    await deps.db
      .prepare(
        `insert into kith_away (kith_campaign_id, away_at) values (?1, ?2)
         on conflict (kith_campaign_id) do update set away_at = max(excluded.away_at, away_at + 1)`
      )
      .bind(kithCampaignId, now)
      .run()
    // Read after that: one linked since finds it hidden itself (`closeIfAway`).
    for (const gameId of await linked()) await deps.game(gameId).sendHome()
    return { ok: true }
  }
  const away = await deps.db
    .prepare('select away_at from kith_away where kith_campaign_id = ?1')
    .bind(kithCampaignId)
    .first<{ away_at: number }>()
  // Never hidden here: nothing went home, so nothing comes back.
  if (away === null) return { ok: true }
  const gameIds = await linked()
  for (const gameId of gameIds) {
    await returnAll(deps.game(gameId), gameId, deps)
    // What changed about their pilots while it was hidden: Kith.town heard none of it. Before the
    // doors open, so a try that stops short is made again.
    await deps.game(gameId).tellKithAll()
  }
  const opened = await deps.db
    .prepare('delete from kith_away where kith_campaign_id = ?1 and away_at = ?2 returning 1')
    .bind(kithCampaignId, away.away_at)
    .first()
  // Hidden again meanwhile: what just came back goes home once more.
  for (const gameId of gameIds)
    if (opened === null) await closeIfAway(deps, gameId)
    else await tellMembers(deps, gameId)
  return { ok: true }
}

/** Every member's open tabs read their list again: nothing else tells one who had no units to come back. */
async function tellMembers(deps: Pick<CallDeps, 'db' | 'account'>, gameId: string): Promise<void> {
  const told = (await membersOf(deps.db, gameId)).map(person => deps.account(person).gamesChanged())
  // Best effort: a tab not told has the list right at its next read.
  await Promise.allSettled(told)
}

async function membersOf(db: SharedDb, gameId: string): Promise<string[]> {
  const { results } = await db
    .prepare('select discord_id from memberships where game_id = ?1')
    .bind(gameId)
    .all<{ discord_id: string }>()
  return results.map(row => row.discord_id)
}

/** Every member's units back from their Builder, those still there. */
async function returnAll(
  room: GameRoomStub,
  gameId: string,
  deps: Pick<CallDeps, 'db' | 'account' | 'newId'>
): Promise<void> {
  const missed: unknown[] = []
  for (const person of await membersOf(deps.db, gameId))
    await bringBack(room, deps.account(person), gameId, person, deps.newId, { quiet: true }).catch(
      error => missed.push(error)
    )
  // Still owed: the doors stay shut until Kith asks again and they come too.
  if (missed.length > 0) throw missed[0]
  await room.shownAgain()
}
