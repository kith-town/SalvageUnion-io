/**
 * This site's copy of a campaign that Kith.town keeps (docs/architecture/kith.md §11): who runs
 * it and plays in it, its name, its invite and Kith.town's channel for it. Every change is made
 * on Kith.town first (`./kithChange.ts`), which sends the campaign whole, with a number, after
 * each (`KithSite.campaign`). `takeCopy` is the one way in: a copy with a higher number than the
 * one held replaces it, any other is let go, so copies may come twice or out of order.
 *
 * A copy is stored first and then settled into the Game: its room takes the roster and the name
 * (`GameRoom.keep`), which publishes them. Cut off part way, the same steps are done again when
 * Kith sends it again, which it does until this answers with the number.
 */

import type { CampaignCopy, CampaignPerson, CopyAnswer } from 'kithtown/client'
import { campaignCopyOf, isKithPerson, kithNames } from 'kithtown/kith/worker'
import { d1Sql } from 'kithtown/worker/d1'
import type { KeptRoster } from '../../rooms/game/copied'
import { reportError } from '../errorReports'
import { profileOf } from './accounts'
import type { SharedDb } from './db'
import type { CallDeps } from './gameCalls'
import { kithLinkOf } from './kith'
import { isAway, notAway, shown } from './kithAway'
import { bindKithChannel, clearKithChannel } from './kithChannel'
import { kithKnows, noteKithRemoval } from './kithSeats'
import { accountOf, accountsHere } from './kithSite'
import { beingMade } from './kithStart'
import { later } from './later'
import type { Named } from './people'
import { outwardName } from './people'
import { bringBack } from './rejoin'
import { act } from './unitHomes'

/** What taking a copy reaches: a call's deps, whoever made it. */
export type CopyDeps = Pick<
  CallDeps,
  'db' | 'game' | 'account' | 'bot' | 'kith' | 'newId' | 'waitUntil'
>

type Row = {
  link: string
  number: number
  copy: string
  before: string | null
  settled: number
  invite: string | null
}
/** The copy a Game here has, and the last one settled before it under the same link, if any. */
export type Held = Omit<Row, 'copy' | 'before'> & {
  gameId: string
  copy: CampaignCopy
  before: CampaignCopy | null
}

/** How many newer copies may land while one is settled before Kith is left to send again. */
const MAX_ROUNDS = 5

/** The newest copy of Game `gameId`'s campaign, while the two are linked. */
export async function heldCopy(db: SharedDb, gameId: string): Promise<Held | null> {
  const row = await db
    .prepare(
      `select link, number, copy, before, settled, invite from kith_copies
       where game_id = ?1 and link is not null`
    )
    .bind(gameId)
    .first<Row>()
  if (row === null) return null
  const before = row.before === null ? null : (JSON.parse(row.before) as CampaignCopy)
  return {
    ...row,
    gameId,
    copy: JSON.parse(row.copy) as CampaignCopy,
    before: before?.link === row.link ? before : null
  }
}

/** The Game a Kith.town invite code joins, or null for a code that is no Game's now. */
export async function gameOfKithInvite(db: SharedDb, code: string): Promise<string | null> {
  const row = await db
    .prepare(
      `select k.game_id from kith_copies k join games g on g.game_id = k.game_id
       where k.invite = ?1 and k.link is not null and ${notAway('k.game_id')}`
    )
    .bind(code)
    .first<{ game_id: string }>()
  return row?.game_id ?? null
}

const accountsOf = (db: SharedDb, who: CampaignPerson): Promise<string[]> =>
  accountsHere(d1Sql(db as never), kithNames(who))

/** Kith's `person` for whoever the rooms here name `person`, or for a player with no account here, by that name. */
export async function personOn(
  db: SharedDb,
  copy: CampaignCopy,
  person: string
): Promise<string | null> {
  for (const player of copy.players)
    if (player.person === person || (await accountsOf(db, player)).includes(person))
      return player.person
  return null
}

/** Whether the copy's Game is here to take it: linked to that campaign, or its GM's and to none. */
async function takes(db: SharedDb, copy: CampaignCopy): Promise<boolean> {
  const gameId = copy.siteCampaignId
  const row = await db
    .prepare(
      `select l.kith_campaign_id as linked, m.discord_id as mediator, k.let_go,
         exists (select 1 from kith_unlinked where game_id = ?1) as off
       from games g left join kith_links l on l.game_id = g.game_id
       left join kith_copies k on k.game_id = g.game_id
       left join memberships m on m.game_id = g.game_id and m.mediator = 1
       where g.game_id = ?1 limit 1`
    )
    .bind(gameId)
    .first<{ linked: string | null; mediator: string | null; let_go: string | null; off: number }>()
  if (row === null) {
    if (await beingMade(db, gameId))
      throw new Error('that Campaign is being made just now: send it again')
    return false
  }
  if (row.off === 1 || row.let_go === copy.link) return false
  if (row.linked !== null) return row.linked === copy.campaignId
  return row.mediator !== null && (await accountsOf(db, copy.gm)).includes(row.mediator)
}

/**
 * `KithSite.campaign`, and what Kith answers a change with: keep the copy if it is newer than
 * the one here, and answer the number this site then has. `gone`: there is no such Campaign here
 * any more, and Kith unlinks it.
 */
export async function takeCopy(
  deps: CopyDeps,
  raw: unknown,
  now: number = Date.now()
): Promise<CopyAnswer> {
  const { db } = deps
  const copy = campaignCopyOf(raw)
  if (copy === null) throw new Error('not a copy of a campaign')
  if (!(await takes(db, copy))) return { gone: true }
  const gameId = copy.siteCampaignId
  const taken = await db
    .prepare(
      `insert into kith_copies (game_id, link, number, kith_campaign_id, copy, taken_at)
       values (?1, ?2, ?3, ?4, ?5, ?6)
       on conflict (game_id) do update set link = excluded.link,
         before = iif(kith_copies.settled >= kith_copies.number, kith_copies.copy, kith_copies.before),
         number = excluded.number, kith_campaign_id = excluded.kith_campaign_id,
         copy = excluded.copy, let_go = null, taken_at = excluded.taken_at
       where excluded.number > kith_copies.number returning number`
    )
    .bind(gameId, copy.link, copy.number, copy.campaignId, JSON.stringify(copy), now)
    .first()
  if (taken === null) {
    const held = await heldCopy(db, gameId)
    if (held && held.settled >= held.number) return { number: held.number }
  }
  const settled = await settle(deps, gameId, now)
  return settled === null ? { gone: true } : { number: settled.number }
}

/**
 * Write the newest copy of Game `gameId` into it, again if a newer one lands meanwhile. Done
 * twice, the second changes nothing: what it `changed` was amiss. Null when it has no copy.
 */
export async function settle(
  deps: CopyDeps,
  gameId: string,
  now: number = Date.now()
): Promise<{ number: number; changed: string[] } | null> {
  for (let round = 0; round < MAX_ROUNDS; round++) {
    const held = await heldCopy(deps.db, gameId)
    if (held === null) return null
    const { changed, waiting } = await write(deps, held, now)
    const done = await deps.db
      .prepare(
        `update kith_copies set settled = number, waiting = ?3
         where game_id = ?1 and number = ?2 and link is not null returning number`
      )
      .bind(gameId, held.number, JSON.stringify(waiting))
      .first()
    if (done !== null) return { number: held.number, changed }
  }
  throw new Error('newer copies kept arriving: send it again')
}

async function write(
  deps: CopyDeps,
  held: Held,
  now: number
): Promise<{ changed: string[]; waiting: CampaignPerson[] }> {
  const { db } = deps
  const { copy, gameId } = held
  const room = deps.game(gameId)
  const first = (await kithLinkOf(db, gameId)) !== copy.campaignId
  if (first)
    await db
      .prepare(
        `insert into kith_links (game_id, kith_campaign_id, linked_at)
         select ?1, ?2, ?3 where exists (select 1 from kith_copies
             where game_id = ?1 and number = ?4 and link is not null)
           and not exists (select 1 from kith_unlinked where game_id = ?1)
         on conflict (game_id) do update set kith_campaign_id = excluded.kith_campaign_id,
           linked_at = excluded.linked_at`
      )
      .bind(gameId, copy.campaignId, now, held.number)
      .run()

  // The room's own word on who is in it, whatever the shared rows missed.
  await room.republish()
  const { roster, waiting, came, seated, changed } = await rosterOf(deps, held, now)
  // Noted first, as every join is, so deleting an account finds the Game.
  for (const person of came) await deps.account(person).joinedGame(gameId)
  const moved = await room.keep(roster)
  if (moved && changed.length === 0) changed.push('name')
  for (const person of came) {
    // Back on Kith.town's word: a removal here no longer holds, and what it took comes back too.
    await noteKithRemoval(db, gameId, outwardName(db, person), false)
    if (copy.shown) await bringBack(room, deps.account(person), gameId, person, deps.newId)
  }
  // Said while they had no seat there, their pilots went nowhere: linking may have given one to
  // anybody here, and a later copy to somebody who was in this Campaign all along.
  const everybody = first || (held.before === null && held.settled < held.number)
  const pilots = everybody ? room.tellKithAll() : Promise.all(seated.map(one => room.tellKith(one)))
  await later(deps, pilots)

  const gm: Named = { person: roster.mediator, discordId: await outwardName(db, roster.mediator) }
  await newInvite(deps, held, gm)
  const { campaignId, channel } = copy
  if (channel === null) await clearKithChannel(db, gameId)
  else await bindKithChannel(deps, gm, gameId, { campaignId, channelId: channel.channelId }, now)
  await shown({ kithCampaignId: campaignId, shown: copy.shown }, deps, now)
  return { changed, waiting }
}

/** Whether they came off the Game here (`noteKithRemoval`), by any name Kith has for them. */
async function cameOff(db: SharedDb, gameId: string, player: CampaignPerson): Promise<boolean> {
  const row = await db
    .prepare(
      `select 1 from kith_seat_removals
       where game_id = ?1 and discord_id in (select value from json_each(?2))`
    )
    .bind(gameId, JSON.stringify(kithNames(player)))
    .first()
  return row !== null
}

/**
 * The roster the copy asks for: its GM as the Mediator, a place for each player with an account
 * here, however many they have, and none for anybody else. Somebody with no account here is only
 * `waiting`: none is made for them, and their place comes with their first sign-in (`comeIn`).
 * Somebody Kith has no name for can't be on a copy, so they stay.
 */
async function rosterOf(deps: CopyDeps, held: Held, now: number) {
  const { db } = deps
  const { copy, before, gameId, number } = held
  const { results } = await db
    .prepare('select discord_id as person, mediator from memberships where game_id = ?1')
    .bind(gameId)
    .all<{ person: string; mediator: number }>()
  const here = new Set(results.map(row => row.person))
  /** The account they play with here, if they do, else the one their sign-in lands in. */
  const one = (accounts: string[]) => accounts.find(id => here.has(id)) ?? accounts[0]

  const gms = await accountsOf(db, copy.gm)
  const [discordId = '', ...aliases] = kithNames(copy.gm)
  const { name, avatarUrl } = copy.gm
  const mediator =
    one(gms) ??
    (await accountOf({ sql: d1Sql(db as never) }, { discordId, aliases, name, avatarUrl }, now))
      .person
  const wanted = new Set([mediator])
  // Settled already, whoever it seated has had their pilot said.
  const was = held.settled < number ? before : copy
  const seatedBefore = new Set(was?.players.map(player => player.person))
  /** Whoever got their seat on Kith.town with this copy, in this Campaign already or not. */
  const seated = new Set<string>()
  const waiting: CampaignPerson[] = []
  const players = await Promise.all(
    copy.players.map(async player => ({ player, accounts: await accountsOf(db, player) }))
  )
  for (const { player, accounts } of players) {
    if (accounts.includes(mediator)) continue
    const person = one(accounts)
    // One that has ended keeps its roster there, so whoever came off here since stays off.
    const sits = person !== undefined && here.has(person)
    if (copy.state === 'ended' && !sits && (await cameOff(db, gameId, player))) continue
    if (person === undefined) waiting.push(player)
    else {
      wanted.add(person)
      if (!sits || !seatedBefore.has(player.person)) seated.add(person)
    }
  }

  const came = [...wanted].filter(person => !here.has(person))
  const goes: KeptRoster['goes'] = []
  for (const person of here) {
    if (wanted.has(person)) continue
    const kithName = await outwardName(db, person)
    if (!isKithPerson(kithName) || !(await kithKnows(db, kithName))) continue
    const removed = await db
      .prepare('select 1 from kith_seat_removals where game_id = ?1 and discord_id = ?2')
      .bind(gameId, kithName)
      .first()
    goes.push({ userId: person, removed: removed !== null })
  }
  const joins = await Promise.all(
    came.map(async person => ({
      userId: person,
      ...(await profileOf(deps, { accountId: person, person }))
    }))
  )
  const ran = results.filter(row => row.mediator === 1).map(row => row.person)
  const changed = [
    ...(ran.length === 1 && ran[0] === mediator ? [] : ['gm']),
    ...(goes.length > 0 || came.some(person => person !== mediator) ? ['players'] : [])
  ]
  const roster: KeptRoster = { number, name: copy.name, mediator, joins, goes }
  return { roster, waiting, came, seated: [...seated], changed }
}

/** Kith made a new invite: the Game's own old one stops with the one it replaced. */
async function newInvite(deps: CopyDeps, held: Held, gm: Named): Promise<void> {
  const { copy, gameId, number, invite } = held
  if (copy.invite === null || copy.invite === invite) return
  if (invite !== null) {
    const room = deps.game(gameId)
    await act(room, gm.person, 'resetInvite', undefined as never)
    await room.republish()
  }
  await deps.db
    .prepare('update kith_copies set invite = ?3 where game_id = ?1 and number = ?2')
    .bind(gameId, number, copy.invite)
    .run()
}

/** The players on the copy who have no account here yet, for the Game's own to see: Kith's name for each. */
export async function waitingOn(
  db: SharedDb,
  gameId: string
): Promise<{ person: string; name: string }[]> {
  const row = await db
    .prepare('select waiting from kith_copies where game_id = ?1 and link is not null')
    .bind(gameId)
    .first<{ waiting: string }>()
  const waiting = JSON.parse(row?.waiting ?? '[]') as CampaignPerson[]
  return waiting.map(({ person, name }) => ({ person, name }))
}

/** Somebody signed in whom a copy lists as `waiting`, as they had no account here: in the Game now. Never throws. */
export async function comeIn(deps: CopyDeps, who: Named & { accountId: string }): Promise<void> {
  try {
    const { results } = await deps.db
      .prepare(
        `select distinct k.game_id from kith_copies k, json_each(k.waiting) w
         where k.waiting <> '[]' and k.link is not null
           and (?1 in (json_extract(w.value, '$.discordId'), json_extract(w.value, '$.attachedDiscord'),
               'account:' || json_extract(w.value, '$.accountId'))
             or exists (select 1 from accounts a where a.account_id = ?2
               and a.central_id = 'kith:' || json_extract(w.value, '$.accountId')))`
      )
      .bind(who.discordId, who.accountId)
      .all<{ game_id: string }>()
    // Each by itself: one that can't be settled just now keeps nobody out of the others.
    await Promise.all(
      results.map(({ game_id }) =>
        settle(deps, game_id).catch(error =>
          reportError(error, { where: 'kith.come-in', gameId: game_id })
        )
      )
    )
  } catch (error) {
    reportError(error, { where: 'kith.come-in' })
  }
}

/**
 * Kith no longer has Game `gameId` linked: it is this site's own from now, as it stands. A copy
 * sent before that comes late links nothing again (`let_go`).
 */
export async function unlink(deps: CopyDeps, gameId: string): Promise<void> {
  const { db } = deps
  const kithCampaignId = await kithLinkOf(db, gameId)
  // Hidden with its campaign, it shows again: nothing would say so any more.
  if (kithCampaignId !== null && (await isAway(db, gameId)))
    await shown({ kithCampaignId, shown: true }, deps)
  await clearKithChannel(db, gameId)
  await db.batch([
    db
      .prepare(
        `update kith_copies set let_go = link, link = null, waiting = '[]'
         where game_id = ?1 and link is not null`
      )
      .bind(gameId),
    db.prepare('delete from kith_links where game_id = ?1').bind(gameId),
    db.prepare('delete from kith_adoptions where game_id = ?1').bind(gameId)
  ])
}
