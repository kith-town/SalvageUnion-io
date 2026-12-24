/**
 * A Campaign's name and its GM are Kith.town's (ADR-070, kith.md §11); a Game
 * keeps a copy. Changed here, Kith is asked first and the copy changes once it
 * has taken it (`askKithFirst`); renamed there, Kith tells the Games linked to
 * it (`renamed`, `KithSite.renamed`). A Game with no Kith campaign changes alone.
 */

import { KithError } from 'kithtown/client'
import type { RenamedInput } from 'kithtown/kith/worker'
import { isKithPerson, readKithTable, renamedOf, siteGateway } from 'kithtown/kith/worker'
import { gameName } from '../../rooms/game/roster'
import { RoomRefusal } from '../../rooms/refusal'
import type { GameRoomStub } from '../roomStubs'
import type { CallDeps } from './gameCalls'
import { bindLinkedChannel, kithLinkOf, takeKithName } from './kith'
import { AWAY, closeIfAway, isAway } from './kithAway'
import type { HandOver } from './kithHandBack'
import { payHandBack, writeHandOver } from './kithHandBack'
import { isRefused, nameOwed, nameSettled, oweName, runsThere, sayNow } from './kithSay'
import { kithKnows } from './kithSeats'
import type { Named } from './people'
import { outwardName } from './people'

/** What a rename or a hand-over is refused with; nothing has changed here. */
const REFUSALS = {
  unreachable:
    'Kith.town can’t be reached just now, so nothing was changed here: try again in a moment.',
  refused:
    'Kith.town wouldn’t take this, so nothing was changed here: try it on the campaign’s page on Kith.town.',
  unsure:
    'Kith.town didn’t say whether it took this, so nothing was changed here yet: make the same change again in a moment.',
  unknownYou:
    'Kith.town still has somebody else running this Campaign and can’t give it back to you yet: sign in to Kith.town first.',
  unknownGm:
    'Kith.town doesn’t know them yet, so they can’t be handed this Campaign: ask them to sign in to Kith.town first.',
  elsewhere:
    'This Campaign is also played on another game site, so it can’t be handed over from here yet.',
  notTheirs:
    'Somebody else runs this Campaign on Kith.town, so only they can rename it or hand it over.',
  unseen:
    'Nobody in this Campaign has signed in to Kith.town, which holds its name: sign in there first, then rename it.',
  linkedTwice:
    'Another of your Campaigns shares this one’s Kith.town campaign, so neither can be handed over until the other is deleted.',
  theyRunAnother:
    'They run another Campaign that shares this one’s Kith.town campaign, so they can’t be handed this one until theirs is deleted.'
} as const

type Deps = Pick<CallDeps, 'db' | 'game' | 'kith' | 'bot' | 'waitUntil'>

/** What the Mediator changes: the name, or who runs it from now on (as the rooms name them). */
type Change = { name?: string | undefined; mediator?: string | undefined }

/** What is left to do with Kith once the room has answered. */
type Asked = {
  /** The hand-over Kith took: done once the room has made it, or handed back if it won't. */
  handOver?: HandOver | undefined
  /** Takes back that the new name is owed Kith, for a rename the room then refused. */
  unname?: (() => Promise<void>) | undefined
  /**
   * After the room has changed. Kith had no campaign yet: told what the Game is now, since it may
   * have made one. It had, and the name is new: read back, since a newer one may have come from
   * there before the room took this.
   */
  settle?: (() => Promise<void>) | undefined
}

/**
 * Makes a Mediator's change here (`make`) once Kith has taken it, and settles with Kith after.
 * Finished though the page closes, so Kith and the Game change together.
 */
export function throughKith(
  deps: Deps,
  who: Named,
  gameId: string,
  change: Change,
  make: () => Promise<unknown>
): Promise<null> {
  const later = deps.waitUntil ?? ((work: Promise<unknown>) => work)
  const all = async () => {
    const asked = await askKithFirst(deps, who, gameId, change)
    try {
      await make()
    } catch (error) {
      // They left while Kith was asked, say.
      if (asked?.handOver) await later(asked.handOver.back())
      // Refused, not merely unanswered: the room may have taken one it didn't answer.
      if (error instanceof RoomRefusal) await asked?.unname?.().catch(() => undefined)
      throw error
    }
    // A miss is settled by the hourly run, which finds nothing to hand back.
    await asked?.handOver?.done().catch(() => undefined)
    const room = deps.game(gameId)
    try {
      await room.republish()
    } finally {
      // Made here whether its shared rows landed or not: tried again first, since those are said.
      if (asked?.settle) {
        const { settle } = asked
        await later(
          room.republish().then(settle, (error: unknown) => {
            console.warn(`[kith] ${gameId} was not settled`, error)
          })
        )
      }
    }
    return null
  }
  const done = all()
  deps.waitUntil?.(done.catch(() => undefined))
  return done
}

/**
 * Ask Kith for a Mediator's change before it is made here; returns when it may
 * be. Throws what the player reads when it may not. What the room itself would
 * refuse is not asked at all, so Kith never takes a change the Game then doesn't.
 */
async function askKithFirst(
  deps: Deps,
  who: Named,
  gameId: string,
  change: Change
): Promise<Asked | undefined> {
  if (deps.kith === undefined) return undefined
  if (change.name === undefined && change.mediator === undefined) return undefined
  const roster = async () => {
    const read = await deps.game(gameId).act(who.person, 'members', undefined as never)
    return read.ok ? read.value : []
  }
  const members = await roster()
  const runs = (among: typeof members) => among.some(m => m.userId === who.person && m.mediator)
  if (!runs(members)) return undefined
  const name = change.name === undefined ? undefined : gameName(change.name)
  const to = members.find(m => m.userId === change.mediator)
  // Nobody here, or whoever alone runs it already: the room's to answer.
  const alone = members.filter(m => m.mediator).length === 1
  if (change.mediator !== undefined && (to === undefined || (to.mediator && alone)))
    return undefined

  const { db, kith } = deps
  const off = await db
    .prepare('select 1 as off from kith_unlinked where game_id = ?1')
    .bind(gameId)
    .first()
  if (off !== null) return undefined
  // One Kith still owes this Game: the campaign is somebody else's there until it is paid.
  const back = await payHandBack({ ...deps, kith }, gameId)
  if (back === 'unsaid') throw new RoomRefusal(REFUSALS.unsure)
  const campaignId = await linkProvisioned(deps, who, gameId)
  const unsaid = (): never => {
    throw new RoomRefusal(REFUSALS.unsure)
  }
  const runsIt = (name: string, campaignId: string): Promise<boolean> =>
    runsThere(kith, name, { siteCampaignId: gameId, campaignId }).catch(unsaid)
  /**
   * Whether a change Kith answers `none` to is made here all the same: its campaign is gone (or
   * nobody here can see it); `next` runs it there already; or whoever does isn't in this Game
   * (their account here went, and the Mediator stepped in), so nobody here could hand it over.
   */
  const madeAlone = async (campaignId: string, next: string | undefined): Promise<boolean> => {
    const names = await Promise.all(members.map(m => outwardName(db, m.userId)))
    const seen = await Promise.all(
      names.map(async name => {
        if (!isKithPerson(name) || !(await kithKnows(db, name))) return null
        const table = await readKithTable(siteGateway(kith, name), campaignId)
        if (table === 'away') throw new RoomRefusal(REFUSALS.unsure)
        return { name, table }
      })
    )
    const asked = seen.filter(one => one !== null)
    if (asked.length > 0 && asked.every(one => one.table === 'refused')) return true
    if (next === undefined) {
      if (asked.length === 0) throw new RoomRefusal(REFUSALS.unseen)
      return false
    }
    // A circle's owner runs what's in it beside its GM, so `next` alone, or it may be another's.
    const others = await Promise.all(
      asked.map(async ({ name }) => name !== next && (await runsIt(name, campaignId)))
    )
    return !others.includes(true)
  }
  if (!isKithPerson(who.discordId) || !(await kithKnows(db, who.discordId))) {
    // Owed by whoever links the two, in place of one an earlier Mediator gave it.
    if (campaignId === null)
      return name === undefined ? undefined : { unname: await oweName(db, gameId, name) }
    // Nobody Kith can name runs a campaign there.
    const next = to === undefined ? undefined : await outwardName(db, to.userId)
    if (!(await madeAlone(campaignId, next))) throw new RoomRefusal(REFUSALS.notTheirs)
    return undefined
  }
  let gm: string | undefined
  if (to !== undefined) {
    if (campaignId !== null) {
      const mine = await runsAnother(db, gameId, campaignId, who.person)
      // Handed this one too, they could hand on neither. Gone from Kith, it holds nobody up.
      const theirs = await runsAnother(db, gameId, campaignId, to.userId)
      if ((mine || theirs) && !(await madeAlone(campaignId, undefined)))
        throw new RoomRefusal(mine ? REFUSALS.linkedTwice : REFUSALS.theyRunAnother)
    }
    gm = await outwardName(db, to.userId)
    if (!isKithPerson(gm) || !(await kithKnows(db, gm))) {
      // Kith can't be told of them, so a Game on Kith keeps its Mediator.
      if (campaignId !== null && !(await madeAlone(campaignId, undefined)))
        throw new RoomRefusal(REFUSALS.unknownGm)
      // Not linked, Kith may still have one waiting for it: asked with nothing to change.
      if (
        campaignId === null &&
        (await runsThere(kith, who.discordId, { siteCampaignId: gameId }).catch(unsaid))
      )
        throw new RoomRefusal(REFUSALS.unknownGm)
      return undefined
    }
  }
  // Who runs it before Kith is asked, which tells a hand-over it then made from one it didn't. Not
  // answered at all, it is said now, before the page gives up waiting.
  const [mine, theirs] =
    campaignId === null || gm === undefined
      ? [true, false]
      : await Promise.all([runsIt(who.discordId, campaignId), runsIt(gm, campaignId)])
  const about = { siteCampaignId: gameId, ...(campaignId === null ? {} : { campaignId }) }
  const ask = () =>
    siteGateway(kith, who.discordId).siteCampaignChanged({
      ...about,
      ...(name === undefined ? {} : { name }),
      ...(gm === undefined ? {} : { gm })
    })
  // A hand-over is asked once more when no answer came: one Kith made all the same answers
  // `none` to whoever ran it before, so the Game follows. A rename is not: a newer one may
  // have been made meanwhile, and Kith tells the Game of any it took (`renamed`).
  let again = false
  /** Whether Kith made the hand-over though it didn't say so: the Game follows. */
  const landed = async (): Promise<boolean> => {
    if (campaignId === null || gm === undefined) return false
    // Whoever owns its circle ran it before and still does: the other of the two tells.
    if (!theirs) return runsIt(gm, campaignId)
    return mine && !(await runsIt(who.discordId, campaignId))
  }
  // Written down first, so one cut off from here on is settled later.
  const handOver =
    to === undefined
      ? undefined
      : await writeHandOver({ ...deps, kith }, gameId, campaignId, {
          person: to.userId,
          ranBefore: theirs,
          askedBy: who.person
        })
  if (handOver === null)
    throw new RoomRefusal(
      back === 'unknown'
        ? REFUSALS.unknownYou
        : back === 'elsewhere'
          ? REFUSALS.elsewhere
          : REFUSALS.unsure
    )
  /** Answered the first time, or never theirs to hand over, Kith took nothing. */
  const taken = () => again && mine
  const settled = async (): Promise<Asked | undefined> => {
    const owed = name === undefined ? null : await nameOwed(db, gameId)
    const answer = await ask()
      .catch((error: unknown) => {
        if (gm === undefined || isRefused(error)) throw error
        again = true
        return ask()
      })
      .catch(async (error: unknown) => {
        console.warn(
          `[kith] a change to ${gameId} was not taken`,
          error instanceof KithError ? error.code : error
        )
        const refused = isRefused(error)
        // Refused, one not linked is renamed alone. Unanswered it waits, linked or not: Kith may
        // have a campaign for it that is still to be linked, and would keep the old name.
        if (campaignId === null && gm === undefined && refused) return { outcome: 'none' as const }
        if (!refused && (await landed())) return { outcome: 'changed' as const }
        throw new RoomRefusal(refused ? REFUSALS.refused : REFUSALS.unsure)
      })
    // `later` or `none` to a second ask may be the first one landing as it was asked.
    const missed = again && (answer.outcome === 'later' || answer.outcome === 'none')
    const outcome = missed && (await landed()) ? 'changed' : answer.outcome
    if (outcome === 'unknown-gm') throw new RoomRefusal(REFUSALS.unknownGm)
    if (outcome === 'elsewhere') throw new RoomRefusal(REFUSALS.elsewhere)
    if (outcome === 'later') throw new RoomRefusal(REFUSALS.unsure)
    // Linked while Kith was asked: it knows the campaign by its own id now.
    if (outcome === 'none' && campaignId === null && (await kithLinkOf(db, gameId)) !== null) {
      await handOver?.done()
      return askKithFirst(deps, who, gameId, change)
    }
    if (outcome === 'none' && campaignId !== null && !(await madeAlone(campaignId, gm)))
      throw new RoomRefusal(REFUSALS.notTheirs)
    if (outcome === 'changed') await nameSettled(db, gameId, owed)
    const unname =
      outcome === 'none' && campaignId === null && name !== undefined
        ? await oweName(db, gameId, name)
        : undefined
    const settle =
      outcome === 'none' && campaignId === null
        ? async () => {
            const linked = await kithLinkOf(db, gameId)
            // A miss of a new GM is made good when Kith asks to link it (`adopt`).
            const about = { gameId, campaignId: linked }
            const said = sayNow({ db, kith }, who, about, name === undefined ? 'gm' : undefined)
            const outcome = await said.catch(() => 'none')
            if (outcome === 'changed') await nameSettled(db, gameId, name ?? null)
          }
        : gm === undefined && campaignId !== null && outcome === 'changed'
          ? async () => void (await takeKithName({ ...deps, kith }, who, gameId, campaignId))
          : undefined
    // `none` the second time may be a hand-over Kith made without saying so; the first, it made none.
    if (outcome === 'changed' || taken()) return { handOver, unname, settle }
    await handOver?.done()
    return { unname, settle }
  }
  try {
    return await settled()
  } catch (error) {
    await (taken() ? handOver?.unsure() : handOver?.done())
    throw error
  }
}

/**
 * The campaign Kith asked for a Game for (`provision`), when that call stopped before linking
 * the two: linked now, so what changes here changes there too. Null when there is none.
 */
async function linkProvisioned(
  deps: Deps,
  who: Named,
  gameId: string,
  now = Date.now()
): Promise<string | null> {
  const { db } = deps
  const row = await db
    .prepare(
      `select kith_campaign_id from kith_provisions
       where game_id = ?1 and discord_id = ?2 and linked_at is null`
    )
    .bind(gameId, who.person)
    .first<{ kith_campaign_id: string }>()
  if (row === null) return kithLinkOf(db, gameId)
  await db
    .prepare(
      `insert into kith_links (game_id, kith_campaign_id, linked_at)
       select ?1, ?2, ?3 where not exists (select 1 from kith_unlinked where game_id = ?1)
       on conflict (game_id) do nothing`
    )
    .bind(gameId, row.kith_campaign_id, now)
    .run()
  // Hidden with its campaign meanwhile, it closes as the others did, and nothing changes in it.
  if (await isAway(db, gameId)) {
    await closeIfAway(deps, gameId)
    throw new RoomRefusal(AWAY)
  }
  const kithDeps = { ...deps, kith: deps.kith, bot: deps.bot }
  // Finished only with its name, which Kith may have told nobody here: missed, the next change
  // or Kith's own next try takes it.
  const taken = await takeKithName(kithDeps, who, gameId, row.kith_campaign_id)
  if (taken === false) throw new RoomRefusal(REFUSALS.unreachable)
  await db
    .prepare('update kith_provisions set linked_at = ?3 where discord_id = ?1 and game_id = ?2')
    .bind(who.person, gameId, now)
    .run()
  const table = taken === true ? undefined : taken
  const bound = bindLinkedChannel(kithDeps, who, gameId, row.kith_campaign_id, table)
  await (deps.waitUntil ?? (work => work))(bound.catch(() => undefined))
  return kithLinkOf(db, gameId)
}

/** Whether they mediate another Game linked to the same Kith campaign, which would still name them its GM. */
async function runsAnother(
  db: CallDeps['db'],
  gameId: string,
  campaignId: string,
  person: string
): Promise<boolean> {
  const row = await db
    .prepare(
      `select 1 from kith_links k join memberships m on m.game_id = k.game_id
       where k.kith_campaign_id = ?1 and k.game_id != ?2 and m.discord_id = ?3 and m.mediator = 1`
    )
    .bind(campaignId, gameId, person)
    .first()
  return row !== null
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
