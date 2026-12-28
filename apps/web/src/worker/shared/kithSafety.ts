/**
 * `kith.safety` `{gameId, change}`: a Game's Safety tab (ADR-070), whose lines and
 * veils, codes of conduct and suggestion box Kith.town keeps. A `change` (a line
 * or veil added or taken off, a suggestion) is made first; without one it only
 * reads. Null while the Game isn't on Kith.town.
 *
 * Nothing here is logged or kept: nobody, the Mediator included, is ever told
 * who added a line.
 */
import type { CampaignSafety, SafetyChange } from 'kithtown/kith/core'
import { KithRefusal, kithSafety, safetyChangeOf } from 'kithtown/kith/worker'
import { RoomRefusal } from '../../rooms/refusal'
import type { CallDeps } from './gameCalls'
import { kithLinkOf, member, refusalOf } from './kith'
import type { Named } from './people'

/** Kith.town's no in its own words, but never its "Sign in first" to somebody signed in here. */
function stillRefused(error: unknown): never {
  if (error instanceof KithRefusal && error.code === 'kith' && error.status === 401)
    throw new RoomRefusal(
      'Kith.town doesn’t have you in this Campaign yet: ask your Mediator for its invite.'
    )
  return refusalOf(error)
}

export async function safetyOnKith(
  deps: Pick<CallDeps, 'db' | 'kith'>,
  who: Named,
  a: { gameId: string; change?: SafetyChange | null }
): Promise<CampaignSafety | null> {
  await member(deps.db, a.gameId, who)
  const change = a.change == null ? null : safetyChangeOf(a.change)
  if (change === null && a.change != null)
    throw new RoomRefusal('Write something first, and keep it short.')
  const campaignId = await kithLinkOf(deps.db, a.gameId)
  if (campaignId === null && change === null) return null
  return kithSafety(deps.kith, who.discordId, campaignId, change).catch(stillRefused)
}
