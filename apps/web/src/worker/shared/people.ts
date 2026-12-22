/**
 * Who the rooms and the shared rows name a person as (docs/architecture/rooms.md,
 * "Who a person is"): their account's id, for good. Discord and Kith.town are
 * told the name they know, `discordId`.
 */

import type { KithBinding } from 'kithtown/client'
import { accountById, accountIdOfAttached, personOfAccount } from 'kithtown/worker/auth'
import { d1Sql } from 'kithtown/worker/d1'
import { reportError } from '../errorReports'
import type { DiscordAccount } from './accounts'
import { accountByDiscordId, signInProfile } from './accounts'
import type { SharedDb } from './db'

/** The site Kith.town's names are given by (`HAND_OFF.trusts`). */
const KITH = 'kith'

/** A person by both names: `person` to the rooms here, `discordId` to Discord and Kith.town. */
export type Named = { discordId: string; person: string }

/** `who` with the name the rooms here give them. */
export function named<T extends { accountId: string; discordId: string }>(who: T): T & Named {
  return { ...who, person: who.accountId }
}

/** What Discord and Kith.town call somebody the rooms name `person`. */
export async function outwardName(db: SharedDb, person: string): Promise<string> {
  const account = await accountById(d1Sql(db as never), person)
  return account === null ? person : personOfAccount(account, KITH)
}

/**
 * The account of whoever attached this Discord to theirs at Kith.town, having
 * signed up by email or Google. Throws while Kith.town can't say (the kit waits
 * five seconds), so nobody with an account is told they have none. Reported
 * here, since what asks (the bot's reads, a roll's entry) carries on without it.
 */
async function attachedAccount(
  db: SharedDb,
  discordId: string,
  kith: KithBinding
): Promise<DiscordAccount | null> {
  const on = { relay: kith, trusts: KITH }
  const accountId = await accountIdOfAttached(d1Sql(db as never), on, discordId).catch(error => {
    reportError(error, { where: 'people.attachedAccount' })
    throw error
  })
  const profile = accountId === null ? null : await signInProfile(db, accountId)
  return accountId === null || profile === null
    ? null
    : { account_id: accountId, name: profile.name, avatar_url: profile.avatar_url }
}

/** The account a Discord user signs in with, or null, and their name in the rooms. */
export async function discordPerson(
  db: SharedDb,
  discordId: string,
  kith: KithBinding | undefined
): Promise<{ account: DiscordAccount | null; person: string }> {
  const account =
    (await accountByDiscordId(db, discordId)) ??
    (kith ? await attachedAccount(db, discordId, kith) : null)
  return { account, person: account?.account_id ?? discordId }
}
