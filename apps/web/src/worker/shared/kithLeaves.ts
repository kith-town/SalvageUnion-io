/**
 * Somebody who came off the Kith table comes off the Game linked to it (kith.md §8), for a Game
 * that has no copy of its campaign yet: with one, the copy says who is in it (`./kithCopy.ts`).
 */

import type { UnseatInput } from 'kithtown/kith/worker'
import { kithNames, ProvisionRefusal, seatedOf } from 'kithtown/kith/worker'
import type { Sql } from 'kithtown/worker/d1'
import type { GameRoomStub } from '../roomStubs'
import type { SharedDb } from './db'
import { gameFor } from './kithSeats'
import { personHere } from './kithSite'
import { outwardName } from './people'

/**
 * `KithSite.unseat`: take a player who left the Kith table, or was taken off it, off
 * the Game here linked to it, as their own leaving would, their units home with them.
 * No removal is kept, so either site's invite brings them back. One who joined here
 * since they left there (`leftAt`) stays. Somebody not in it, or its Mediator, is
 * fine already.
 */
export async function unseat(
  raw: UnseatInput,
  deps: {
    db: SharedDb
    sql: Sql
    game: (gameId: string) => Pick<GameRoomStub, 'act' | 'dismiss' | 'republish'>
  }
): Promise<Record<string, never>> {
  const kithCampaignId = seatedOf(raw)?.kithCampaignId
  if (kithCampaignId === undefined || !Number.isFinite(raw.leftAt))
    throw new ProvisionRefusal('Not a Kith table')
  const game = await gameFor(deps.db, kithCampaignId)
  if (game === null || game === 'ambiguous')
    throw new ProvisionRefusal('No one Campaign here is linked to that Kith.town campaign')
  const gm = game.mediator === null ? null : await outwardName(deps.db, game.mediator)
  if (typeof raw.gm !== 'string' || gm !== raw.gm)
    throw new ProvisionRefusal('That Campaign’s Mediator is not the one Kith checked')
  const here = await personHere(deps, kithNames(raw))
  if (here === null) return {}
  const room = deps.game(game.gameId)
  const member = await room.act(here.person, 'membership', undefined as never)
  if (!member.ok) throw new Error(`unseat: ${member.refusal}`)
  // The second they left in is before a joining in it: Kith counts in seconds.
  if (member.value === null || member.value.mediator) return {}
  if (member.value.joinedAt >= (raw.leftAt + 1) * 1000) return {}
  const answer = await room.dismiss(here.person, here.person)
  // Refused, a unit still on its way out say: not a no for Kith to keep, so asked again.
  if (!answer.ok) throw new Error(`unseat: ${answer.refusal}`)
  await room.republish()
  return {}
}
