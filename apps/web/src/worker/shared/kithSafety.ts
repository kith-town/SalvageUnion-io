/**
 * `kith.safety` `{gameId, change}`: a Game's Safety tab (ADR-070), whose lines and
 * veils, codes of conduct and suggestion box Kith.town keeps. A `change` (a line
 * or veil added or taken off, a suggestion) is made first; without one it only
 * reads. Null while the Game isn't on Kith.town.
 *
 * Nothing here is logged or kept: nobody, the Mediator included, is ever told
 * who added a line.
 */
import { mayBindChannel } from 'game-domain/games/discord'
import type { CampaignSafety, SafetyChange } from 'kithtown/kith/core'
import { KithRefusal, kithSafety, safetyChangeOf } from 'kithtown/kith/worker'
import { RoomRefusal } from '../../rooms/refusal'
import type { KithDeps } from './kith'
import { kithLinkOf, member, refusalOf } from './kith'
import { seatOnKith } from './kithLeaves'
import type { Named } from './people'

/** Kith.town has them in no such campaign (404), or has never met them (401): a seat may mend both. */
const unseated = (error: unknown): error is KithRefusal =>
  error instanceof KithRefusal &&
  error.code === 'kith' &&
  (error.status === 404 || error.status === 401)

/** Kith.town's no in its own words, but never its "Sign in first" to somebody signed in here. */
function stillRefused(error: unknown): never {
  if (unseated(error) && error.status === 401)
    throw new RoomRefusal(
      'Kith.town doesn’t have you in this Campaign yet: ask your Mediator for its invite.'
    )
  return refusalOf(error)
}

export async function safetyOnKith(
  deps: KithDeps,
  who: Named,
  a: { gameId: string; change?: SafetyChange | null }
): Promise<CampaignSafety | null> {
  const seat = await member(deps.db, a.gameId, who)
  const change = a.change == null ? null : safetyChangeOf(a.change)
  if (change === null && a.change != null)
    throw new RoomRefusal('Write something first, and keep it short.')
  const campaignId = await kithLinkOf(deps.db, a.gameId)
  if (campaignId === null && change === null) return null
  const ask = () => kithSafety(deps.kith, who.discordId, campaignId, change)
  try {
    return await ask()
  } catch (error) {
    // Seated here before a seat here was a seat on Kith.town, as `kith.table` mends.
    if (!unseated(error) || mayBindChannel(seat)) return refusalOf(error)
    // Asked again whatever it says: the page's own `kith.table` may have just seated them.
    if (await seatOnKith(deps, a.gameId, who)) {
      // Said while they had no seat there, their pilot went nowhere. Not waited for.
      const told = deps
        .game(a.gameId)
        .tellKith(who.person)
        .catch(() => undefined)
      await (deps.waitUntil ?? (work => work))(told)
    }
  }
  return ask().catch(stillRefused)
}
