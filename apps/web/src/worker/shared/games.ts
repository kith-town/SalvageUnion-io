/**
 * Games as the other rooms see them: a Game's name and Mediator, who
 * is in it, and its invite code. Each Game room writes its own rows when they
 * change (`roomRows.ts`); an account room lists its Games from here, and an
 * invite link is looked up here before any room is woken.
 */

import type { InvitePilot, InvitePreviewAnswer } from '../../lib/linkPreview/previewSummary'
import type { SharedDb } from './db'
import { notAway } from './kithAway'

/** One member's place in a Game. */
export type MembershipRow = {
  gameId: string
  discordId: string
  mediator: boolean
}

/** A Game the account belongs to, as its lists draw it. */
export type MemberGame = { gameId: string; name: string; mediator: boolean }

type MemberGameColumns = { game_id: string; name: string; mediator: number }

/** Every Game an account belongs to, by name: none hidden with its Kith.town campaign (`./kithAway.ts`), as below. */
export async function gamesOf(db: SharedDb, discordId: string): Promise<MemberGame[]> {
  const { results } = await db
    .prepare(
      `select g.game_id, g.name, m.mediator from memberships m
       join games g on g.game_id = m.game_id
       where m.discord_id = ?1 and ${notAway('g.game_id')} order by g.name`
    )
    .bind(discordId)
    .all<MemberGameColumns>()
  return results.map(row => ({
    gameId: row.game_id,
    name: row.name,
    mediator: row.mediator === 1
  }))
}

/** The id of every Game the shared database has an account in, whether or not its `games` row is there. */
export async function membershipGameIds(db: SharedDb, discordId: string): Promise<string[]> {
  const { results } = await db
    .prepare('select game_id from memberships where discord_id = ?1')
    .bind(discordId)
    .all<{ game_id: string }>()
  return results.map(row => row.game_id)
}

/**
 * Every Game a player is in, as export and deletion both read it: the Games
 * their own room noted (before the act reached the Game) beside the shared
 * database's memberships (written once the Game's publish lands).
 */
export async function playerGameIds(
  db: SharedDb,
  discordId: string,
  noted: readonly string[]
): Promise<string[]> {
  return [...new Set([...noted, ...(await membershipGameIds(db, discordId))])]
}

/** One member's place in one Game, or null when they are not in it. */
export async function membershipOf(
  db: SharedDb,
  gameId: string,
  discordId: string,
  /** `hidden`: in a hidden Game too, for what it still holds (its channel). */
  opts: { hidden?: true } = {}
): Promise<MembershipRow | null> {
  const row = await db
    .prepare(`select mediator from memberships
       where game_id = ?1 and discord_id = ?2 ${opts.hidden ? '' : `and ${notAway('?1')}`}`)
    .bind(gameId, discordId)
    .first<{ mediator: number }>()
  return row === null ? null : { gameId, discordId, mediator: row.mediator === 1 }
}

/**
 * The names a Game's members go by, read from their sign-in, never stored in
 * the Game: by the rooms' name for them (their account's id, or before the move
 * to it their Discord id, or `account:<Kith id>` for one tied to Kith without
 * Discord), the sign-in's name, null where the account has none.
 */
export async function memberAccountNames(
  db: SharedDb,
  gameId: string
): Promise<{ person: string; name: string | null }[]> {
  const { results } = await db
    .prepare(
      `select m.discord_id, a.name from memberships m
       left join accounts a on a.account_id = m.discord_id or a.discord_id = m.discord_id
         or (a.discord_id is null and m.discord_id like 'account:%'
           and a.central_id = 'kith:' || substr(m.discord_id, 9))
       where m.game_id = ?1`
    )
    .bind(gameId)
    .all<{ discord_id: string; name: string | null }>()
  return results.map(row => ({ person: row.discord_id, name: row.name }))
}

/** The Game an invite code joins, or null for a code that is no Game's now. */
export async function gameOfInvite(db: SharedDb, code: string): Promise<string | null> {
  const row = await db
    .prepare(`select game_id from invites where code = ?1 and ${notAway('invites.game_id')}`)
    .bind(code)
    .first<{ game_id: string }>()
  return row?.game_id ?? null
}

/**
 * What an invite may say to whoever holds it: the Game's name, who mediates,
 * and the Pilots in it by name and Class, never the code or a player's name;
 * null for a code that is no Game's now. Kith.town's own invite for a linked Game
 * answers as the Game's does; its codes are told apart by case.
 */
export async function invitePreview(
  db: SharedDb,
  code: string
): Promise<InvitePreviewAnswer | null> {
  const row = await db
    .prepare(
      `select g.name, g.mediated_by, g.description, g.party from games g
       where g.game_id = coalesce((select game_id from invites where code = ?1),
           (select game_id from kith_copies where invite = ?2 and link is not null))
         and ${notAway('g.game_id')}`
    )
    .bind(code.trim().toUpperCase(), code.trim())
    .first<{
      name: string
      mediated_by: string | null
      description: string | null
      party: string | null
    }>()
  return row === null
    ? null
    : {
        gameName: row.name,
        mediatedBy: row.mediated_by,
        ...(row.description ? { description: row.description } : {}),
        ...(row.party ? { party: JSON.parse(row.party) as InvitePilot[] } : {})
      }
}
