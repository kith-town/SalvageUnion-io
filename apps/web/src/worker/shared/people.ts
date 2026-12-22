/**
 * Who the rooms and the shared rows name a person as (docs/architecture/rooms.md,
 * "Who a person is"): their account's id, for good, once the move to it has run
 * (`./personMove.ts`); until then, the name Discord or Kith.town gives them, as
 * `discordId`. Discord and Kith.town are always told `discordId`.
 */

import { accountById, personOfAccount } from 'kithtown/worker/auth'
import { d1Sql } from 'kithtown/worker/d1'
import type { DiscordAccount } from './accounts'
import { accountByDiscordId } from './accounts'
import type { SharedDb } from './db'

/** The site Kith.town's names are given by (`HAND_OFF.trusts`). */
const KITH = 'kith'

/** How far the move has gone: `moved` once people are named by account id, `paused` while it runs. */
export type MoveState = { moved: boolean; paused: boolean }

/** Read afresh on every request: a stale answer would write to a room nobody reads. */
export async function moveState(db: SharedDb): Promise<MoveState> {
  const row = await db
    .prepare('select moved, paused from person_move where id = 1')
    .first<{ moved: number; paused: number }>()
  return { moved: row?.moved === 1, paused: row?.paused === 1 }
}

/** A person by both names: `person` to the rooms here, `discordId` to Discord and Kith.town. */
export type Named = { discordId: string; person: string }

/** `who` with the name the rooms here give them now. */
export async function named<T extends { accountId: string; discordId: string }>(
  db: SharedDb,
  who: T
): Promise<T & Named> {
  const { moved } = await moveState(db)
  return { ...who, person: moved ? who.accountId : who.discordId }
}

/** What Discord and Kith.town call somebody the rooms name `person`: the same name, before the move. */
export async function outwardName(db: SharedDb, person: string): Promise<string> {
  const account = await accountById(d1Sql(db as never), person)
  return account === null ? person : personOfAccount(account, KITH)
}

/** The account a Discord user signs in with, or null, and their name in the rooms. */
export async function discordPerson(
  db: SharedDb,
  discordId: string
): Promise<{ account: DiscordAccount | null; person: string }> {
  const [account, { moved }] = await Promise.all([accountByDiscordId(db, discordId), moveState(db)])
  return { account, person: moved && account !== null ? account.account_id : discordId }
}

/**
 * `request` once its whole body is here: what a slow connection is still
 * sending when saving pauses is then refused, not written mid-move.
 */
export async function arrived(request: Request): Promise<Request> {
  if (request.method !== 'POST') return request
  return new Request(request.url, {
    method: 'POST',
    headers: request.headers,
    body: await request.arrayBuffer()
  })
}

/** What a page or a caller reads while the move runs and nothing is saved. */
export const PAUSED = 'Saving is paused for a few minutes. Your work is kept: try again shortly.'
