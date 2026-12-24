/**
 * Changing a Campaign: joining, leaving, taking somebody off, renaming, handing over, a new
 * invite, deleting (docs/architecture/kith.md §11). One linked to Kith.town changes there first,
 * and here only by the copy Kith answers with (`./kithCopy.ts`), so while Kith can't be reached
 * nothing changes and whoever asked is told so (Jrvs, Dec 24). Any other is this site's own, and
 * Kith is never asked. Play, sheets and the Stop Sign need none of this.
 */

import type { CampaignChange, CampaignCopy } from 'kithtown/client'
import type { RenamedInput } from 'kithtown/kith/worker'
import {
  askKithChange,
  isKithPerson,
  readKithTable,
  renamedOf,
  siteGateway
} from 'kithtown/kith/worker'
import { gameName } from '../../rooms/game/roster'
import { RoomRefusal } from '../../rooms/refusal'
import { reportError } from '../errorReports'
import type { GameRoomStub } from '../roomStubs'
import type { CallDeps, Caller } from './gameCalls'
import { gameOfInvite, membershipOf, playerGameIds } from './games'
import { kithLinkOf } from './kith'
import type { CopyDeps } from './kithCopy'
import { gameOfKithInvite, heldCopy, personOn, settle, takeCopy, unlink } from './kithCopy'
import { linkUp } from './kithLink'
import { kithKnows, noteKithRemoval } from './kithSeats'
import type { Named } from './people'
import { outwardName } from './people'
import { act } from './unitHomes'

/** Why nothing changed, in words for whoever asked; Kith's own no is said as it is. */
export const CHANGE_REFUSALS = {
  away: 'Kith.town can’t be reached, so nothing was changed. Try again in a few minutes.',
  waitlisted:
    'The Campaign is full, so you’re on its waiting list on Kith.town. It shows here once you have a seat.',
  behindInvite:
    'The new link is made on Kith.town, but it isn’t here yet. Reload in a minute to copy it.',
  theirs:
    'Kith.town has somebody else running this Campaign, so its name and Mediator change there.',
  partWay:
    'Kith.town stopped answering part way: some Campaigns you run are handed on already, and your account is still here. Delete it again in a few minutes to finish.',
  behind: 'Kith.town has you in this Campaign, but it isn’t here yet. Reload in a minute.',
  unknownGm:
    'Kith.town doesn’t know them yet, so they can’t be handed this Campaign: ask them to sign in to Kith.town first.',
  noInvite:
    'This Campaign isn’t taking new players on Kith.town, so it has no invite link just now.',
  notValid: 'That invite link is not valid'
} as const

/** The newest copy of a linked Game, asked for now where it has none yet; null when it is this site's own. */
async function copyOf(deps: CopyDeps, gameId: string) {
  if ((await kithLinkOf(deps.db, gameId)) === null) return null
  const held = await heldCopy(deps.db, gameId)
  if (held !== null) return held
  // Linked before this site kept copies: it gets its first now, or with Kith's hourly run.
  if ((await linkUp(deps, gameId, { retry: null })) === 'away')
    throw new RoomRefusal(CHANGE_REFUSALS.away)
  return heldCopy(deps.db, gameId)
}

/**
 * Ask Kith for a change to Game `gameId`'s campaign, as `who`, and take the copy it answers.
 * `alone`: Kith does not keep this one, or can't name them, so the caller makes the change here.
 * `change` names it from the copy held, or null for somebody no copy can have. Throws what the
 * player reads when nothing changed.
 */
async function askKith(
  deps: CopyDeps,
  who: Pick<Named, 'discordId'>,
  gameId: string,
  change: (copy: CampaignCopy) => CampaignChange | null | Promise<CampaignChange | null>,
  { gms = false }: { gms?: boolean } = {}
): Promise<'done' | 'alone'> {
  if (!isKithPerson(who.discordId) || !(await kithKnows(deps.db, who.discordId))) return 'alone'
  const held = await copyOf(deps, gameId)
  // Linked, and Kith won't have it linked by them: its name and GM are not theirs to change here.
  if (held === null && gms) await nobodyElses(deps, who, gameId)
  const asked = held && (await change(held.copy))
  if (!held || !asked) return 'alone'
  const answer = await askKithChange(deps.kith, who.discordId, held.link, asked)
  if (!answer.ok) {
    if (answer.why === 'gone') {
      await unlink(deps, gameId)
      if (asked.change === 'delete') return 'alone'
    }
    throw new KithNo(answer.message, answer.why)
  }
  if (answer.copy !== null)
    // Kith has made the change: kept here now, or when Kith sends it again.
    await takeCopy(deps, answer.copy).catch(error =>
      reportError(error, { where: 'kith.change', gameId, change: asked.change })
    )
  if (answer.outcome === 'waitlisted') throw new RoomRefusal(CHANGE_REFUSALS.waitlisted)
  return 'done'
}

/** Refuses while a linked campaign is still on Kith; one they can't see there is taken for gone. */
async function nobodyElses(deps: CopyDeps, who: Pick<Named, 'discordId'>, gameId: string) {
  const campaignId = await kithLinkOf(deps.db, gameId)
  if (campaignId === null || deps.kith === undefined) return
  const got = await readKithTable(siteGateway(deps.kith, who.discordId), campaignId)
  if (got === 'refused') return
  throw new RoomRefusal(got === 'away' ? CHANGE_REFUSALS.away : CHANGE_REFUSALS.theirs)
}

/** Kith didn't make a change, and `why`. */
class KithNo extends RoomRefusal {
  constructor(
    message: string,
    readonly why: 'away' | 'unsure' | 'refused' | 'gone'
  ) {
    super(message)
  }
}

/** Finished though the page closes, so what Kith made is made here too. */
function finished<T>(deps: Pick<CallDeps, 'waitUntil'>, work: Promise<T>): Promise<T> {
  deps.waitUntil?.(work.catch(() => undefined))
  return work
}

/** Whether they run the Game, hidden or not. Anybody else's change is the room's to refuse, and Kith isn't asked. */
const runs = async (deps: CopyDeps, gameId: string, person: string): Promise<boolean> =>
  (await membershipOf(deps.db, gameId, person, { hidden: true }))?.mediator === true

/** The Mediator renames the Game: on Kith.town where it is linked, else `here`. */
export async function renameGame(
  deps: CopyDeps,
  who: Caller,
  a: { gameId: string; name: string },
  here: () => Promise<unknown>
): Promise<void> {
  const name = gameName(a.name)
  const change = () => ({ change: 'rename', name }) as const
  if (!(await runs(deps, a.gameId, who.person))) return void (await here())
  if ((await finished(deps, askKith(deps, who, a.gameId, change, { gms: true }))) === 'alone')
    await here()
}

/** The Mediator hands the Game to `to`: on Kith.town where it is linked, else `here`. */
export async function handOver(
  deps: CopyDeps,
  who: Caller,
  a: { gameId: string; to: string },
  here: () => Promise<unknown>
): Promise<void> {
  if (a.to === who.person || !(await runs(deps, a.gameId, who.person))) return void (await here())
  const change = async (copy: CampaignCopy) => {
    const person = await personOn(deps.db, copy, a.to)
    if (person === null) throw new RoomRefusal(CHANGE_REFUSALS.unknownGm)
    return { change: 'hand-over', person } as const
  }
  if ((await finished(deps, askKith(deps, who, a.gameId, change, { gms: true }))) === 'alone')
    await here()
}

/** `person` leaves, or its Mediator takes them off, somebody with no account here yet included. */
export async function comeOff(
  deps: CopyDeps,
  who: Caller,
  { gameId, person }: { gameId: string; person: string }
): Promise<void> {
  const { db } = deps
  const removed = person !== who.person
  const mediates = await runs(deps, gameId, who.person)
  const kithName = await outwardName(db, person)
  const noted = removed && (await membershipOf(db, gameId, person, { hidden: true })) !== null
  const here = async () => {
    const answer = await deps.game(gameId).dismiss(who.person, person)
    if (!answer.ok) throw new RoomRefusal(answer.refusal)
    if (noted) await noteKithRemoval(db, gameId, kithName, true)
    await deps.game(gameId).republish()
  }
  // What the room refuses is never asked: a Mediator leaving, somebody else's removal.
  if (removed !== mediates) return here()
  const work = async () => {
    let alone = false
    // Noted before Kith is asked, whose copy may come first: the room tells the table of a
    // removal, and keeps what coming back returns.
    if (noted) await noteKithRemoval(db, gameId, kithName, true)
    const change = async (copy: CampaignCopy): Promise<CampaignChange | null> => {
      // Its roster there stays as it was: they come off here alone, and no copy has them back.
      if (copy.state === 'ended' && (noted || !removed)) {
        alone = !removed
        return null
      }
      if (!removed) return { change: 'leave' }
      const theirs = await personOn(db, copy, person)
      return theirs === null ? null : { change: 'remove', person: theirs }
    }
    try {
      if ((await askKith(deps, who, gameId, change)) === 'alone') {
        // First, so no copy that comes meanwhile has them back.
        if (alone) await noteKithRemoval(db, gameId, kithName, true)
        await here()
      }
    } catch (error) {
      // Not known to be made, a copy may still take them off: then the note stands.
      if ((noted || alone) && !(error instanceof KithNo && error.why === 'unsure'))
        await noteKithRemoval(db, gameId, kithName, false)
      throw error
    }
  }
  return finished(deps, work())
}

/** The Mediator deletes the Game: let go on Kith.town first, where it is linked, then ended `here`. */
export async function deleteGame(
  deps: CopyDeps,
  who: Caller,
  gameId: string,
  here: () => Promise<unknown>
): Promise<void> {
  const work = async () => {
    if (await runs(deps, gameId, who.person)) {
      const asked = await askKith(deps, who, gameId, () => ({ change: 'delete' }))
      // This site's own from here, so an ending cut short is tried again without Kith.
      if (asked === 'done') await unlink(deps, gameId)
    }
    await here()
  }
  return finished(deps, work())
}

/** The Game's invite code: Kith.town's where it is linked, else the room's own (`here`). */
export async function inviteOf(
  deps: CopyDeps,
  who: Caller,
  gameId: string,
  here: () => Promise<string>
): Promise<string> {
  if (!(await runs(deps, gameId, who.person))) return here()
  const held = await copyOf(deps, gameId)
  if (held === null) return here()
  if (held.copy.invite === null) throw new RoomRefusal(CHANGE_REFUSALS.noInvite)
  return held.copy.invite
}

/** A new invite code, the old ones ended with it: Kith.town's where the Game is linked, else the room's own (`here`). */
export async function newInviteOf(
  deps: CopyDeps,
  who: Caller,
  gameId: string,
  here: () => Promise<string>
): Promise<string> {
  if (!(await runs(deps, gameId, who.person))) return here()
  let replaced: string | null = null
  const change = ({ invite }: CampaignCopy) => {
    replaced = invite
    return { change: 'new-invite', replaces: invite } as const
  }
  if ((await finished(deps, askKith(deps, who, gameId, change))) === 'alone') return here()
  const now = await inviteOf(deps, who, gameId, here)
  if (now === replaced) throw new RoomRefusal(CHANGE_REFUSALS.behindInvite)
  return now
}

/**
 * Join by an invite code, the Game's own or Kith.town's: seated on Kith.town where it is linked,
 * else `here`, by the room's own code.
 */
export async function joinBy(
  deps: CopyDeps,
  who: Caller,
  raw: string,
  here: (gameId: string, code: string) => Promise<{ kind: 'joined' | 'already'; gameId: string }>
): Promise<{ kind: 'joined' | 'already'; gameId: string }> {
  const { db } = deps
  const code = raw.trim()
  const own = await gameOfInvite(db, code.toUpperCase())
  // Kith's codes are told apart by case.
  const gameId = own ?? (await gameOfKithInvite(db, code))
  if (gameId === null) throw new RoomRefusal(CHANGE_REFUSALS.notValid)
  const member = async () => (await membershipOf(db, gameId, who.person)) !== null
  if ((await kithLinkOf(db, gameId)) !== null && (await member()))
    return { kind: 'already', gameId }
  const work = async () => {
    const join = { change: 'join', ...(own === null ? { invite: code } : {}) } as const
    if ((await askKith(deps, who, gameId, () => join)) === 'alone')
      return here(gameId, own === null ? await ownCode(deps, gameId) : code)
    // On the copy already, as an account of theirs here that is gone was: settled for this one.
    if (!(await member())) await settle(deps, gameId)
    if (!(await member())) throw new RoomRefusal(CHANGE_REFUSALS.behind)
    return { kind: 'joined', gameId } as const
  }
  return finished(deps, work())
}

/** The room's own code, for somebody Kith can't name who followed Kith's. */
async function ownCode(deps: CopyDeps, gameId: string): Promise<string> {
  const row = await deps.db
    .prepare('select discord_id as person from memberships where game_id = ?1 and mediator = 1')
    .bind(gameId)
    .first<{ person: string }>()
  if (row === null) throw new RoomRefusal(CHANGE_REFUSALS.notValid)
  return act(deps.game(gameId), row.person, 'inviteCode', undefined as never)
}

/**
 * Before an account goes: each linked Game it mediates is handed, on Kith.town, to whoever has
 * been in it longest of those Kith takes, as the room would hand it on; with nobody to take it,
 * it is let go there as if deleted, and is this site's own. Throws while Kith can't say, and
 * then nothing of the account has gone.
 */
export async function letCampaignsGo(
  deps: CopyDeps,
  who: Named,
  noted: readonly string[]
): Promise<void> {
  const { db } = deps
  let some = false
  /** Whether Kith took it; its no is an answer too. */
  const took = async (gameId: string, change: Parameters<typeof askKith>[3]) => {
    try {
      const done = (await askKith(deps, who, gameId, change)) === 'done'
      some ||= done
      return done
    } catch (error) {
      if (error instanceof KithNo && error.why === 'refused') return false
      throw some ? new RoomRefusal(CHANGE_REFUSALS.partWay) : error
    }
  }
  for (const gameId of await playerGameIds(db, who.person, noted)) {
    if (!(await runs(deps, gameId, who.person))) continue
    const held = await copyOf(deps, gameId)
    if (held === null) continue
    const members = await deps.game(gameId).act(who.person, 'members', undefined as never)
    let handed = false
    for (const { userId } of members.ok ? members.value : []) {
      if (handed || userId === who.person) continue
      const person = await personOn(db, held.copy, userId)
      handed = person !== null && (await took(gameId, () => ({ change: 'hand-over', person })))
    }
    if (!handed && (await took(gameId, () => ({ change: 'delete' })))) await unlink(deps, gameId)
  }
}

/** How long a Game Kith asked for is waited for; one asked for again later takes the name then. */
const MAKING_MS = 10 * 60_000

/**
 * Kith's new name for a campaign, on every Game linked to it. Throws when a room
 * didn't take it, so Kith tells it again; told twice, nothing changes.
 */
export async function renamed(
  deps: { db: CallDeps['db']; game(gameId: string): Pick<GameRoomStub, 'renamed'> },
  raw: RenamedInput,
  now = Date.now()
): Promise<{ ok: true }> {
  const told = renamedOf(raw)
  if (told === null) throw new Error('renamed: ill-formed')
  // One being made for it now (`provision`) has the name Kith had then: told again once it is
  // linked. Read first, so one linked while the others are told is not missed.
  const making = await deps.db
    .prepare(
      `select 1 as making from kith_provisions
       where kith_campaign_id = ?1 and linked_at is null and made_at > ?2`
    )
    .bind(told.kithCampaignId, now - MAKING_MS)
    .first()
  const { results } = await deps.db
    .prepare('select game_id from kith_links where kith_campaign_id = ?1')
    .bind(told.kithCampaignId)
    .all<{ game_id: string }>()
  await Promise.all(results.map(({ game_id }) => deps.game(game_id).renamed(told.name)))
  if (making !== null) throw new Error('renamed: its Game is still being made')
  return { ok: true }
}
