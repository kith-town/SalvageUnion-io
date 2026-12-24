/**
 * Accounts as the sign-in keeps them (`accounts`, `migrations/0007_sign_in.sql`):
 * read here by Discord id, for the bot, and by account id for the profile
 * Discord gives a player.
 */

import type { Profile } from '../../rooms/account/shelf'
import type { SharedDb } from './db'
import { playerGameIds } from './games'
import { homebrewShelf } from './homebrew'
import type { Named } from './people'

/** The account a Discord user signs in with: Discord's name and avatar. */
export type DiscordAccount = {
  account_id: string
  name: string | null
  avatar_url: string | null
}

/**
 * The name and avatar a player shows everywhere (their `me`, each Game's
 * roster, the bot): their own (`AccountRoom.profile`) where they set one, else
 * Discord's.
 */
export function shownProfile(
  own: Profile | null,
  discord: Pick<DiscordAccount, 'name' | 'avatar_url'> | null
): Profile {
  return {
    displayName: own?.displayName ?? discord?.name ?? null,
    avatarUrl: own?.avatarUrl ?? discord?.avatar_url ?? null
  }
}

/** What a roster shows of a player with an account here, by {@link shownProfile}. */
export async function profileOf(
  deps: {
    db: SharedDb
    account(person: string): { profile(actor: string): Promise<Profile | null> }
  },
  who: { accountId: string; person: string }
): Promise<Profile> {
  const [discord, own] = await Promise.all([
    signInProfile(deps.db, who.accountId),
    deps.account(who.person).profile(who.person)
  ])
  return shownProfile(own, discord)
}

/** The account signed in with Discord user `discordId`, or null for none. */
export function accountByDiscordId(
  db: SharedDb,
  discordId: string
): Promise<DiscordAccount | null> {
  return db
    .prepare('select account_id, name, avatar_url from accounts where discord_id = ?1')
    .bind(discordId)
    .first<DiscordAccount>()
}

/** The profile sign-in keeps for account `accountId`: Discord's name and avatar, and the email. */
export function signInProfile(
  db: SharedDb,
  accountId: string
): Promise<{ name: string | null; avatar_url: string | null; email: string | null } | null> {
  return db
    .prepare('select name, avatar_url, email from accounts where account_id = ?1')
    .bind(accountId)
    .first()
}

/** Game ids bound per `kith_links` read: under D1's 100 bound values. */
const LINK_BATCH = 90

/** A stored JSON body read back, kept as text where it is not JSON. */
function parsed(body: string): unknown {
  try {
    return JSON.parse(body)
  } catch {
    return body
  }
}

/**
 * What a player's account export carries from here: one section per thing
 * `deleteRoomAccount` takes from the shared database, so what can be
 * downloaded is what deleting removes. Their Games come as deletion reaches
 * them (`playerGameIds`), with the roles the shared database knows. Each
 * section is its own key, so one leaves alone when the site stops holding it.
 */
export async function exportedRows(
  db: SharedDb,
  who: Named & { accountId: string },
  noted: readonly string[]
) {
  const { discordId, person, accountId } = who
  const all = <Row>(sql: string, ...binds: string[]) =>
    db
      .prepare(sql)
      .bind(...binds)
      .all<Row>()
      .then(r => r.results)
  const [
    reports,
    roles,
    gameIds,
    homebrew,
    crews,
    sheets,
    totals,
    channels,
    feedback,
    provisions,
    adoptions,
    seatAnswers,
    handOvers,
    kithLinks,
    kithPicks,
    joins,
    leavings,
    removals
  ] = await Promise.all([
    homebrewShelf(db).reportsBy(person),
    all<{ game_id: string; mediator: number }>(
      'select game_id, mediator from memberships where discord_id = ?1',
      person
    ),
    playerGameIds(db, person, noted),
    all<{
      app_id: string
      chassis_ref: string | null
      name: string
      body: string
      made_by: string
      shared_at: number | null
    }>(
      'select app_id, chassis_ref, name, body, made_by, shared_at from homebrew_patterns where owner_id = ?1 order by app_id',
      person
    ),
    all<{
      app_id: string
      game_id: string
      body: string
      made_by: string
      shared_at: number | null
    }>(
      'select app_id, game_id, body, made_by, shared_at from crew_patterns where owner_id = ?1 order by app_id',
      person
    ),
    all<{ kind: string; app_id: string; page: string; created_at: number; updated_at: number }>(
      'select kind, app_id, page, created_at, updated_at from public_sheets where owner_id = ?1 or room = ?2 order by kind, app_id',
      person,
      `account:${person}`
    ),
    all<{
      pilots: number
      mechs: number
      crawlers: number
      npcs: number
      patterns: number
      updated_at: number
    }>(
      'select pilots, mechs, crawlers, npcs, patterns, updated_at from account_totals where discord_id = ?1',
      person
    ),
    all<{
      channel_id: string
      guild_id: string | null
      channel_name: string | null
      game_id: string | null
      bound_at: number
    }>(
      'select channel_id, guild_id, channel_name, game_id, bound_at from channel_bindings where bound_by = ?1 order by bound_at',
      person
    ),
    all<{
      kind: string
      text: string | null
      page: string | null
      created_at: number
      issue: number | null
    }>(
      'select kind, text, page, created_at, issue from feedback where sender in (?1, ?2) order by created_at',
      `discord:${discordId}`,
      `user:${accountId}`
    ),
    all<{ kith_campaign_id: string; game_id: string; made_at: number }>(
      'select kith_campaign_id, game_id, made_at from kith_provisions where discord_id = ?1 order by made_at',
      person
    ),
    all<{ kith_campaign_id: string; game_id: string; adopted_at: number }>(
      'select kith_campaign_id, game_id, adopted_at from kith_adoptions where discord_id = ?1 order by adopted_at',
      person
    ),
    all<{
      kith_campaign_id: string
      game_id: string
      answered_at: number
      refusal: string | null
    }>(
      'select kith_campaign_id, game_id, answered_at, refusal from kith_seat_asks where discord_id = ?1 order by answered_at',
      person
    ),
    all<{ kith_campaign_id: string | null; game_id: string; owed_at: number }>(
      'select kith_campaign_id, game_id, owed_at from kith_hand_backs where ?1 in (discord_id, asked_by) order by owed_at',
      person
    ),
    all<{ linked_at: number }>('select linked_at from kith_linked where discord_id = ?1', person),
    all<{ kith_campaign_id: string; name: string; game_id: string; picked_at: number }>(
      'select kith_campaign_id, name, game_id, picked_at from kith_picks where discord_id = ?1 order by picked_at',
      person
    ),
    all<{ game_id: string; joined_at: number; invited_at: number | null }>(
      'select game_id, joined_at, invited_at from kith_joins where person = ?1 order by joined_at',
      person
    ),
    all<{ kith_campaign_id: string; game_id: string; removed: number; left_at: number }>(
      'select kith_campaign_id, game_id, removed, left_at from kith_leaves where person = ?1 order by left_at',
      person
    ),
    all<{ game_id: string; removed_at: number }>(
      'select game_id, removed_at from kith_seat_removals where discord_id = ?1 order by removed_at',
      discordId
    )
  ])
  const roleOf = new Map(roles.map(g => [g.game_id, g]))
  // D1 binds at most 100 values a query, so a long-running Mediator's Games go in batches.
  const batches: string[][] = []
  for (let at = 0; at < gameIds.length; at += LINK_BATCH)
    batches.push(gameIds.slice(at, at + LINK_BATCH))
  const links = (
    await Promise.all(
      batches.map(ids =>
        all<{ game_id: string; kith_campaign_id: string }>(
          `select game_id, kith_campaign_id from kith_links where game_id in (${ids.map((_, n) => `?${n + 1}`).join(', ')})`,
          ...ids
        )
      )
    )
  ).flat()
  const kithOf = new Map(links.map(l => [l.game_id, l.kith_campaign_id]))
  return {
    homebrewReports: reports,
    games: gameIds.map(gameId => ({
      gameId,
      mediator: roleOf.get(gameId)?.mediator === 1,
      kithTable: kithOf.get(gameId) ?? null
    })),
    homebrew: homebrew.map(h => ({
      appId: h.app_id,
      chassis: h.chassis_ref,
      name: h.name,
      madeBy: h.made_by,
      sharedAt: h.shared_at,
      body: parsed(h.body)
    })),
    crewPatterns: crews.map(c => ({
      appId: c.app_id,
      gameId: c.game_id,
      madeBy: c.made_by,
      sharedAt: c.shared_at,
      body: parsed(c.body)
    })),
    publicSheets: sheets.map(p => ({
      kind: p.kind,
      appId: p.app_id,
      page: p.page,
      createdAt: p.created_at,
      updatedAt: p.updated_at
    })),
    totals: totals[0] ?? null,
    discordChannels: channels.map(c => ({
      channelId: c.channel_id,
      guildId: c.guild_id,
      channelName: c.channel_name,
      gameId: c.game_id,
      boundAt: c.bound_at
    })),
    feedback: feedback.map(f => ({
      kind: f.kind,
      text: f.text,
      page: f.page,
      sentAt: f.created_at,
      emailed: f.issue !== null
    })),
    kithProvisions: provisions.map(k => ({
      kithTable: k.kith_campaign_id,
      gameId: k.game_id,
      madeAt: k.made_at
    })),
    kithAdoptions: adoptions.map(k => ({
      kithTable: k.kith_campaign_id,
      gameId: k.game_id,
      adoptedAt: k.adopted_at
    })),
    kithSeatAnswers: seatAnswers.map(k => ({
      kithTable: k.kith_campaign_id,
      gameId: k.game_id,
      answeredAt: k.answered_at,
      refusal: k.refusal
    })),
    kithJoins: joins.map(k => ({
      gameId: k.game_id,
      joinedAt: k.joined_at,
      invitedAt: k.invited_at
    })),
    kithLeavings: leavings.map(k => ({
      kithTable: k.kith_campaign_id,
      gameId: k.game_id,
      removed: k.removed === 1,
      leftAt: k.left_at
    })),
    removals: removals.map(k => ({ gameId: k.game_id, removedAt: k.removed_at })),
    kithHandOvers: handOvers.map(k => ({
      kithTable: k.kith_campaign_id,
      gameId: k.game_id,
      askedAt: k.owed_at
    })),
    kithLinkedAt: kithLinks[0]?.linked_at ?? null,
    kithPicks: kithPicks.map(k => ({
      kithTable: k.kith_campaign_id,
      name: k.name,
      gameId: k.game_id,
      pickedAt: k.picked_at
    }))
  }
}
