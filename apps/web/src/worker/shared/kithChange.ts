/**
 * Changing a Campaign: joining, leaving, taking somebody off, renaming, handing over, a new
 * invite, deleting (docs/architecture/kith.md §11). One linked to Kith.town changes there first,
 * and here only by the copy Kith answers with (`./kithGames.ts`), so while Kith can't be reached
 * nothing changes and whoever asked is told so (Jrvs, Dec 24). Any other is this site's own, and
 * Kith is never asked. Play, sheets and the Stop Sign need none of this.
 */

import type { CampaignChange, CampaignCopy } from 'kithtown/client'
import type { KithCampaigns, NotChangedOnKith, Starter } from 'kithtown/kith/worker'
import { goneOnKith } from 'kithtown/kith/worker'
import { gameName } from '../../rooms/game/roster'
import { RoomRefusal } from '../../rooms/refusal'
import type { CallDeps, Caller } from './gameCalls'
import { gameOfInvite, membershipOf, playerGameIds } from './games'
import type { KithGamesDeps } from './kithGames'
import { kithOf, mediatorOf } from './kithGames'
import { act } from './unitHomes'

/** Somebody signed in, as the kit asks Kith for them. */
export const starterOf = ({
  accountId,
  discordId
}: Pick<Caller, 'accountId' | 'discordId'>): Starter => ({ accountId, viewer: discordId })

/** Why nothing changed, in words for whoever asked, where the kit's own don't fit here. */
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
  noInvite:
    'This Campaign isn’t taking new players on Kith.town, so it has no invite link just now.',
  notValid: 'That invite link is not valid'
} as const

/** Kith didn't make a change, and `why`. */
class KithNo extends RoomRefusal {
  readonly why: NotChangedOnKith['why']

  constructor({ why, message }: NotChangedOnKith) {
    super(why === 'theirs' || why === 'waitlisted' ? CHANGE_REFUSALS[why] : message)
    this.why = why
  }
}

/**
 * Ask Kith for a change to Game `gameId`'s campaign, as `who`, and take the copy it answers.
 * `alone`: Kith does not keep this one, or can't name them, so the caller makes the change here.
 * Throws what the player reads when nothing changed.
 */
async function askKith(
  campaigns: KithCampaigns,
  who: Pick<Caller, 'discordId'>,
  gameId: string,
  change: (copy: CampaignCopy) => CampaignChange | null | Promise<CampaignChange | null>,
  { gms = false }: { gms?: boolean } = {}
): Promise<'done' | 'alone'> {
  const asked = await campaigns.change(gameId, { viewer: who.discordId, gms }, change)
  if (asked === 'done' || asked === 'alone') return asked
  throw new KithNo(asked)
}

/** Finished though the page closes, so what Kith made is made here too. */
function finished<T>(deps: Pick<CallDeps, 'waitUntil'>, work: Promise<T>): Promise<T> {
  deps.waitUntil?.(work.catch(() => undefined))
  return work
}

/** Whether they run the Game, hidden or not. Anybody else's change is the room's to refuse, and Kith isn't asked. */
const runs = async (
  { db }: Pick<KithGamesDeps, 'db'>,
  gameId: string,
  person: string
): Promise<boolean> => (await membershipOf(db, gameId, person, { hidden: true }))?.mediator === true

/** The Mediator renames the Game: on Kith.town where it is linked, else `here`. */
export async function renameGame(
  deps: KithGamesDeps,
  who: Caller,
  a: { gameId: string; name: string },
  here: () => Promise<unknown>
): Promise<void> {
  const name = gameName(a.name)
  const change = () => ({ change: 'rename', name }) as const
  if (!(await runs(deps, a.gameId, who.person))) return void (await here())
  if (
    (await finished(deps, askKith(kithOf(deps), who, a.gameId, change, { gms: true }))) === 'alone'
  )
    await here()
}

/** The Mediator hands the Game to `to`, one of its players: on Kith.town where it is linked. */
export async function handOver(
  deps: KithGamesDeps,
  who: Caller,
  a: { gameId: string; to: string },
  here: () => Promise<unknown>
): Promise<void> {
  const theirs = async () =>
    (await runs(deps, a.gameId, who.person)) &&
    (await membershipOf(deps.db, a.gameId, a.to, { hidden: true })) !== null
  // What the room refuses is never asked.
  if (a.to === who.person || !(await theirs())) return void (await here())
  const no = await finished(deps, kithOf(deps).handOver(a.gameId, starterOf(who), a.to))
  if (no !== null) throw new KithNo(no)
}

/** `person` leaves, or its Mediator takes them off, somebody with no account here yet included. */
export async function comeOff(
  deps: KithGamesDeps,
  who: Caller,
  { gameId, person }: { gameId: string; person: string }
): Promise<void> {
  const { db } = deps
  const campaigns = kithOf(deps)
  const removed = person !== who.person
  const mediates = await runs(deps, gameId, who.person)
  const noted = removed && (await membershipOf(db, gameId, person, { hidden: true })) !== null
  const here = async () => {
    const answer = await deps.game(gameId).dismiss(who.person, person)
    if (!answer.ok) throw new RoomRefusal(answer.refusal)
    if (noted) await noteOff(campaigns, gameId, person)
    await deps.game(gameId).republish()
  }
  // What the room refuses is never asked: a Mediator leaving, somebody else's removal.
  if (removed !== mediates) return here()
  const work = async () => {
    let alone = false
    // Noted before Kith is asked, whose copy may come first: the room tells the table of a
    // removal, and keeps what coming back returns.
    if (noted) await noteOff(campaigns, gameId, person)
    const change = async (copy: CampaignCopy): Promise<CampaignChange | null> => {
      // Its roster there stays as it was: they come off here alone, and no copy has them back.
      if (copy.state === 'ended' && (noted || !removed)) {
        alone = !removed
        return null
      }
      if (!removed) return { change: 'leave' }
      const theirs = await campaigns.personOn(copy, person)
      return theirs === null ? null : { change: 'remove', person: theirs }
    }
    try {
      if ((await askKith(campaigns, who, gameId, change)) === 'alone') {
        // First, so no copy that comes meanwhile has them back.
        if (alone) await noteOff(campaigns, gameId, person)
        await here()
      }
    } catch (error) {
      // Not known to be made, a copy may still take them off: then the note stands.
      if ((noted || alone) && !(error instanceof KithNo && error.why === 'unsure'))
        await noteOff(campaigns, gameId, person, 'back')
      throw error
    }
  }
  return finished(deps, work())
}

/** `cameOff`, best effort: a miss never undoes the removal or the join it goes with. */
export async function noteOff(
  campaigns: Pick<KithCampaigns, 'cameOff'>,
  gameId: string,
  person: string,
  back?: 'back'
): Promise<void> {
  try {
    await campaigns.cameOff(gameId, person, back)
  } catch (error) {
    console.warn(`[kith] a player off ${gameId} was not ${back ? 'cleared' : 'noted'}`, error)
  }
}

/** The Mediator deletes the Game: let go on Kith.town first, where it is linked, then ended `here`. */
export async function deleteGame(
  deps: KithGamesDeps,
  who: Caller,
  gameId: string,
  here: () => Promise<unknown>
): Promise<void> {
  const work = async () => {
    if (!(await runs(deps, gameId, who.person))) return void (await here())
    const campaigns = kithOf(deps)
    // This site's own from here, so an ending cut short is tried again without Kith.
    if ((await askKith(campaigns, who, gameId, () => ({ change: 'delete' }))) === 'done')
      await campaigns.letGo(gameId)
    // Its rows go with it.
    const row = await deps.db
      .prepare('select asked_id from kith_campaigns where id = ?1')
      .bind(gameId)
      .first<{ asked_id: string | null }>()
    await here()
    if (row !== null && row.asked_id !== null)
      await goneOnKith(deps.kith, who.discordId, row.asked_id)
  }
  return finished(deps, work())
}

/** The Game's invite code: Kith.town's where it is linked, else the room's own (`here`). */
export async function inviteOf(
  deps: KithGamesDeps,
  who: Caller,
  gameId: string,
  here: () => Promise<string>
): Promise<string> {
  if (!(await runs(deps, gameId, who.person))) return here()
  const campaigns = kithOf(deps)
  if ((await campaigns.linkOf(gameId)) === null) return here()
  // Linked before this site kept copies: it gets its first now, or with Kith's hourly run.
  if (
    (await campaigns.held(gameId)) === null &&
    (await campaigns.link(gameId, { retry: null })) === 'away'
  )
    throw new RoomRefusal(CHANGE_REFUSALS.away)
  const held = await campaigns.held(gameId)
  if (held === null) return here()
  if (held.copy.invite === null) throw new RoomRefusal(CHANGE_REFUSALS.noInvite)
  return held.copy.invite
}

/** A new invite code, the old ones ended with it: Kith.town's where the Game is linked, else the room's own (`here`). */
export async function newInviteOf(
  deps: KithGamesDeps,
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
  if ((await finished(deps, askKith(kithOf(deps), who, gameId, change))) === 'alone') return here()
  const now = await inviteOf(deps, who, gameId, here)
  if (now === replaced) throw new RoomRefusal(CHANGE_REFUSALS.behindInvite)
  return now
}

/**
 * Join by an invite code, the Game's own or Kith.town's: seated on Kith.town where it is linked,
 * else `here`, by the room's own code.
 */
export async function joinBy(
  deps: KithGamesDeps,
  who: Caller,
  raw: string,
  here: (gameId: string, code: string) => Promise<{ kind: 'joined' | 'already'; gameId: string }>
): Promise<{ kind: 'joined' | 'already'; gameId: string }> {
  const { db } = deps
  const campaigns = kithOf(deps)
  const code = raw.trim()
  // Kith's codes are told apart by case.
  const [own, kiths] = await Promise.all([
    gameOfInvite(db, code.toUpperCase()),
    campaigns.ofInvite(code)
  ])
  const gameId = own ?? kiths
  if (gameId === null) throw new RoomRefusal(CHANGE_REFUSALS.notValid)
  const member = async () => (await membershipOf(db, gameId, who.person)) !== null
  const [link, already] = await Promise.all([campaigns.linkOf(gameId), member()])
  if (link !== null && already) return { kind: 'already', gameId }
  const work = async () => {
    const join = { change: 'join', ...(own === null ? { invite: code } : {}) } as const
    if ((await askKith(campaigns, who, gameId, () => join)) === 'alone')
      return here(gameId, own === null ? await ownCode(deps, gameId) : code)
    // On the copy already, as an account of theirs here that is gone was: settled for this one.
    if (!(await member())) await campaigns.settle(gameId)
    if (!(await member())) throw new RoomRefusal(CHANGE_REFUSALS.behind)
    return { kind: 'joined', gameId } as const
  }
  return finished(deps, work())
}

/** The room's own code, for somebody Kith can't name who followed Kith's. */
const ownCode = async ({ db, game }: KithGamesDeps, gameId: string): Promise<string> =>
  act(game(gameId), await mediatorOf(db, gameId), 'inviteCode', undefined as never)

/**
 * Before an account goes: each linked Game it mediates is handed, on Kith.town, to whoever has
 * been in it longest of those Kith takes, as the room would hand it on; with nobody to take it,
 * it is let go there as if deleted, and is this site's own. Throws while Kith can't say, and
 * then nothing of the account has gone.
 */
export async function letCampaignsGo(
  deps: KithGamesDeps,
  who: Caller,
  noted: readonly string[]
): Promise<void> {
  const { person } = who
  const theirs: string[] = []
  for (const gameId of await playerGameIds(deps.db, person, noted))
    if (await runs(deps, gameId, person)) theirs.push(gameId)
  const no = await kithOf(deps).giveUp(starterOf(who), theirs, async gameId => {
    const members = await deps.game(gameId).act(person, 'members', undefined as never)
    return (members.ok ? members.value : []).map(one => one.userId).filter(id => id !== person)
  })
  if (no !== null) throw no.partWay ? new RoomRefusal(CHANGE_REFUSALS.partWay) : new KithNo(no)
}
