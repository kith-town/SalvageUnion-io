/**
 * Account deletion on the rooms, by one rule: that **a campaign never dies because one person quit**.
 *
 *  1. Their Pilots come off their Kith.town seats (`./kithForget.ts`); with Kith
 *     away, nothing goes and the player may try again.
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

import type { KithBinding } from 'kithtown/client'
import type { GameActAnswer } from '../../rooms/game/acts'
import { RoomRefusal } from '../../rooms/refusal'
import type { Identity } from '../auth/index'
import type { GameRoomStub } from '../roomStubs'
import type { SharedDb } from './db'
import { playerGameIds } from './games'
import { homebrewShelf } from './homebrew'
import { pilotNames, takeOffKith } from './kithForget'
import { payAllOf } from './kithHandBack'
import { tellLeftBefore } from './kithLeaves'

/** The shared database and the rooms by name: `rooms().GameRoom` / `.AccountRoom.getByName`. */
export type AccountDeletionDeps = {
  db: SharedDb
  game(gameId: string): Pick<GameRoomStub, 'forget' | 'republish' | 'tellKith'> & {
    act(actor: string, name: 'units' | 'membership', args: never): Promise<GameActAnswer<unknown>>
  }
  account(person: string): {
    gameIds(): Promise<string[]>
    exportFor(actor: string): Promise<{ pilots: unknown[] } | null>
    forget(actor: string): Promise<void>
  }
  /** Kith's gateway (`cloudflare.config.ts` `KITH`); unbound, there is nothing of theirs there to take. */
  kith?: KithBinding | undefined
  /** The request's, for work that outlives the answer. */
  waitUntil?: ((work: Promise<unknown>) => void) | undefined
}

const HAND_BACK_WAITS =
  'A Campaign you were being handed hasn’t gone back to its Mediator on Kith.town yet. Nothing was deleted: try again in a moment.'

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
 * @public Delete the account `who` signs in: `null` once it is gone, or the 409
 * `{ errorMessage }` the app says when a step failed.
 */
export async function deleteRoomAccount(
  who: Pick<Identity, 'accountId' | 'discordId' | 'person'>,
  deps: AccountDeletionDeps
): Promise<Response | null> {
  const { db } = deps
  const { discordId, person } = who
  try {
    const account = deps.account(person)
    const gameIds = await playerGameIds(db, person, await account.gameIds())
    const names = deps.kith === undefined ? [] : await kithNamesOf(deps, person, gameIds)
    // First: only they can hand back a campaign they were handed on Kith and never here.
    if (deps.kith && !(await payAllOf({ db, kith: deps.kith, game: deps.game }, person)))
      throw new RoomRefusal(HAND_BACK_WAITS)
    await takeOffKith(deps.kith, discordId, names)
    await tellLeftBefore({ db, kith: deps.kith, game: deps.game }, person)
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

    await db.batch([
      ...homebrewShelf(db).forget(person),
      db.prepare('delete from crew_patterns where owner_id = ?1').bind(person),
      db
        .prepare('delete from public_sheets where owner_id = ?1 or room = ?2')
        .bind(person, `account:${person}`),
      db.prepare('delete from memberships where discord_id = ?1').bind(person),
      db.prepare('delete from kith_provisions where discord_id = ?1').bind(person),
      db.prepare('delete from kith_adoptions where discord_id = ?1').bind(person),
      db.prepare('delete from kith_seat_asks where discord_id = ?1').bind(person),
      db.prepare('delete from kith_linked where discord_id = ?1').bind(person),
      db.prepare('delete from kith_picks where discord_id = ?1').bind(person),
      db.prepare('delete from kith_leaves where person = ?1').bind(person),
      db.prepare('delete from kith_joins where person = ?1').bind(person),
      db.prepare('delete from kith_hand_backs where discord_id = ?1').bind(person),
      db.prepare('update kith_hand_backs set asked_by = null where asked_by = ?1').bind(person),
      db.prepare('delete from account_totals where discord_id = ?1').bind(person),
      db
        .prepare('delete from channel_bindings where game_id is null and bound_by = ?1')
        .bind(person),
      db.prepare('delete from person_ids where person_id = ?1').bind(person),
      // `discord:` as the Worker and the bot write it; `user:` as older site feedback was filed.
      db
        .prepare('delete from feedback where sender in (?1, ?2)')
        .bind(`discord:${discordId}`, `user:${who.accountId}`)
    ])
    // Asked again: a Game page still open may have put a pilot back before its Game let go.
    // After the answer, so Kith being slow never holds up the sign-in's own end.
    const again = takeOffKith(deps.kith, discordId, names).catch(() => undefined)
    if (deps.waitUntil) deps.waitUntil(again)
    else await again
    return null
  } catch (error) {
    console.error('deleting an account failed', error)
    // A room's refusal is said as it is; anything else is not the player's to read.
    const errorMessage = error instanceof RoomRefusal ? error.message : 'unreachable'
    return Response.json({ errorMessage }, { status: 409 })
  }
}
