/**
 * Account deletion on the rooms, by one rule: that **a campaign never dies because one person quit**.
 *
 *  0. Their Pilots come off their Kith.town seats (the seats stay); with Kith
 *     away, nothing goes and the player may try again.
 *  1. Each Campaign they run on Kith.town is handed on there, or let go with nobody to take it
 *     (`giveUp`); with Kith away by then, nothing here goes.
 *  2. Each Game they are in forgets them: their units go, the Mediator's role
 *     passes on if they held it, and a Game left with nobody ends (its channel binding too).
 *     Their Games are those their account room noted and those the shared
 *     database's memberships name, so a Game whose rows never landed is found.
 *  3. Their account room is wiped: their Shelf, solo table and tray; so is the
 *     room they had before the move to account ids.
 *  4. What the shared database holds of theirs goes, in one batch: public
 *     sheets, Homebrew (and its reports and moderation), crew patterns,
 *     memberships, totals, their reports of others' patterns, their solo
 *     channel binding and their feedback.
 *
 * Each step can run again, so a retry after a refusal finishes the job. The
 * caller forgets the sign-in only once this answers `null`.
 */

import { pilotLabelOf } from 'game-domain/pilotLabel'
import { CampaignRefusal } from 'kithtown/kith/worker'
import { RoomRefusal } from '../../rooms/refusal'
import type { Identity } from '../auth/index'
import { membershipOf, playerGameIds } from './games'
import { homebrewShelf } from './homebrew'
import type { KithGamesDeps } from './kithGames'
import { kithOf } from './kithGames'

/** The shared database and the rooms by name: `rooms().GameRoom` / `.AccountRoom.getByName`. */
export type AccountDeletionDeps = Omit<KithGamesDeps, 'account'> & {
  account(person: string): ReturnType<KithGamesDeps['account']> & {
    gameIds(): Promise<string[]>
    exportFor(actor: string): Promise<{ pilots: unknown[] } | null>
    forget(actor: string): Promise<void>
  }
}

const KITH_AWAY =
  'Kith.town can’t be reached just now, so your Pilots could not come off your seats there. Nothing was deleted: try again in a moment.'

/** What a seat calls each of these pilots. */
const pilotNames = (bodies: readonly unknown[]): string[] =>
  bodies.flatMap(body => pilotLabelOf(body as never)?.trim() || [])

/** What Kith.town may call their pilots: those on their Shelf and in each Game. */
async function kithNamesOf(
  deps: AccountDeletionDeps,
  person: string,
  gameIds: readonly string[]
): Promise<string[]> {
  const [shelf, ...crews] = await Promise.all([
    deps.account(person).exportFor(person),
    ...gameIds.map(gameId => deps.game(gameId).act(person, 'units', undefined as never))
  ])
  // A Game that no longer counts them in answers no units: it holds no pilot of theirs.
  const inGames = crews.flatMap(answer =>
    answer.ok && Array.isArray(answer.value)
      ? (answer.value as { kind: string; ownerId?: string; body: unknown }[])
          .filter(unit => unit.kind === 'pilot' && unit.ownerId === person)
          .map(unit => unit.body)
      : []
  )
  return pilotNames([...(shelf?.pilots ?? []), ...inGames])
}

/**
 * Each linked Game they mediate is handed, on Kith.town, to whoever has been in it longest of those
 * Kith takes, as the room would hand it on; with nobody to take it, it is let go there.
 */
export async function handOn(
  deps: AccountDeletionDeps,
  who: Pick<Identity, 'accountId' | 'discordId' | 'person'>,
  gameIds: readonly string[]
): Promise<void> {
  const { person } = who
  const seats = await Promise.all(
    gameIds.map(async id => ({
      id,
      seat: await membershipOf(deps.db, id, person, { hidden: true })
    }))
  )
  const theirs = seats.filter(({ seat }) => seat?.mediator === true).map(({ id }) => id)
  await kithOf(deps).giveUp(who, theirs, async gameId => {
    const members = await deps.game(gameId).act(person, 'members', undefined as never)
    return (members.ok ? members.value : []).map(one => one.userId).filter(id => id !== person)
  })
}

/**
 * @public Delete the account `who` signs in: `null` once it is gone, or the 409
 * `{ errorMessage }` the app says when a step failed.
 */
export async function deleteRoomAccount(
  who: Pick<Identity, 'accountId' | 'discordId' | 'person'>,
  deps: AccountDeletionDeps
): Promise<Response | null> {
  const { db } = deps
  const { discordId, person } = who
  const campaigns = kithOf(deps)
  try {
    const account = deps.account(person)
    const gameIds = await playerGameIds(db, person, await account.gameIds())
    const names = deps.kith === undefined ? [] : await kithNamesOf(deps, person, gameIds)
    // First: with Kith away, nothing goes.
    await campaigns.forgetCharacters(who, names).catch(error => {
      if (!(error instanceof CampaignRefusal)) throw error
      console.warn('[kith] a deleted account’s pilots stayed on Kith.town', error)
      throw new RoomRefusal(KITH_AWAY)
    })
    if (deps.kith) await handOn(deps, who, gameIds)
    for (const gameId of gameIds) {
      const room = deps.game(gameId)
      await room.forget(person)
      // The Game's rows follow now, so nothing below races its publish: a
      // Game that ended has dropped its own row, and its channel goes with it.
      await room.republish()
      await db
        .prepare(
          'delete from channel_bindings where game_id = ?1 and not exists (select 1 from games where game_id = ?1)'
        )
        .bind(gameId)
        .run()
    }

    await account.forget(person)
    await campaigns.forgetAccount(who.accountId)

    await db.batch([
      ...homebrewShelf(db).forget(person),
      db.prepare('delete from crew_patterns where owner_id = ?1').bind(person),
      db
        .prepare('delete from public_sheets where owner_id = ?1 or room = ?2')
        .bind(person, `account:${person}`),
      db.prepare('delete from memberships where person_id = ?1').bind(person),
      db.prepare('delete from kith_provisions where person_id = ?1').bind(person),
      db.prepare('delete from kith_adoptions where person_id = ?1').bind(person),
      db.prepare('delete from kith_linked where person_id = ?1').bind(person),
      db.prepare('delete from kith_picks where person_id = ?1').bind(person),
      // Read by nothing since `kith_campaigns` (0035), which has the copies in use.
      db.prepare('delete from kith_seat_removals where discord_id = ?1').bind(discordId),
      db
        .prepare(`delete from kith_copies where instr(copy || coalesce(before, ''), ?1) > 0`)
        .bind(JSON.stringify(discordId.replace(/^account:/, ''))),
      db.prepare('delete from account_totals where person_id = ?1').bind(person),
      db
        .prepare('delete from channel_bindings where game_id is null and bound_by = ?1')
        .bind(person),
      db.prepare('delete from person_ids where person_id = ?1').bind(person),
      // `discord:` as the Worker and the bot write it; `user:` as older site feedback was filed.
      db
        .prepare('delete from feedback where sender in (?1, ?2)')
        .bind(`discord:${discordId}`, `user:${who.accountId}`)
    ])
    // Asked again: a campaign that ended on Kith.town meanwhile has kept who played whom in it.
    // After the answer, so Kith being slow never holds up the sign-in's own end.
    const again = campaigns.forgetCharacters(who, names).catch(() => undefined)
    if (deps.waitUntil) deps.waitUntil(again)
    else await again
    return null
  } catch (error) {
    console.error('deleting an account failed', error)
    // A room's refusal is said as it is; anything else is not the player's to read.
    const said = error instanceof RoomRefusal || error instanceof CampaignRefusal
    const errorMessage = said ? error.message : 'unreachable'
    return Response.json({ errorMessage }, { status: 409 })
  }
}
