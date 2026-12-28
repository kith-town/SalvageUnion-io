/**
 * Games that come and go with Kith.town (kith.md §9). Deleting a Kith.town
 * account hides the campaigns only that person runs, there and here, until
 * they sign in to Kith.town again (the copy's `shown`, `./kithGames.ts`); every player's own
 * pilots and mechs wait in their Builder meanwhile.
 */

import { notAwaySql } from 'kithtown/kith/worker'
import type { SharedDb } from './db'

const AWAY = 'That Campaign is hidden with its Kith.town campaign'

/** The calls that move a unit into the Game they name: hidden meanwhile, `broughtIn`. */
export const BRINGS_IN: ReadonlySet<string> = new Set(['entities.move'])

/** SQL: the Game whose id is `column` is not hidden with its Kith.town campaign. */
export const notAway = notAwaySql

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
       where m.person_id = ?1`
    )
    .bind(person)
    .all<{ game_id: string; mediator: number; shows: number }>()
  return results.map(row => ({
    gameId: row.game_id,
    mediator: row.mediator === 1,
    hidden: row.shows === 0
  }))
}
