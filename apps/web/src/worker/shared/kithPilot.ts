/**
 * A player's pilot on their seat at the Campaign's Kith table (ADR-070; Jrvs:
 * "name auto, sheet link if shared"). The Campaign's room says it as it changes
 * there (`../pilotsOnKith.ts`), and again as a page of it opens (`kith.character`).
 * A Campaign plays on without Kith: what Kith did not take, the room keeps and
 * says again.
 */

import type { KithBinding } from 'kithtown/client'
import { siteGateway, syncKithSeat } from 'kithtown/kith/worker'
import type { SharedDb } from './db'
import { isAway } from './kithAway'
import { gameFor, kithKnows } from './kithSeats'
import { outwardName } from './people'

/** A pilot as Kith.town shows it: its name, and its sheet when shared. */
export type PilotShown = { name: string; sheetUrl: string | null }

const codeOf = (error: unknown): string =>
  error instanceof Error && 'code' in error ? String(error.code) : ''

/**
 * Whether Kith refused the person asking: they have no seat to put a pilot on, or take one off.
 * It answers the same of a campaign it hides, whose showing again has every pilot said
 * (`./kithAway.ts`). One hidden and shown before it told this site is missed until the
 * player's page opens: asking on would have a seat Kith refused asked after for good.
 */
const refused = (error: unknown): boolean =>
  ['unauthenticated', 'forbidden', 'not_found'].includes(codeOf(error))

/** Their pilot off whatever seat they hold, one its roster leaves out (a ghost's) too; whether that is settled. */
async function takenOff(kith: KithBinding, viewer: string, campaignId: string): Promise<boolean> {
  try {
    await siteGateway(kith, viewer).character(campaignId, { name: null, sheetUrl: null })
    return true
  } catch (error) {
    // `invalid` is of who asks: their account is gone, and Kith was asked to forget them.
    const settled = refused(error) || codeOf(error) === 'invalid'
    if (!settled) console.warn('[kith] taking a pilot off its Kith seat failed', error)
    return settled
  }
}

/** Whether Kith answers, and lists no player's seat of theirs there: a GM's shows no pilot. */
async function seatless(kith: KithBinding, viewer: string, campaignId: string): Promise<boolean> {
  try {
    const { roster } = await siteGateway(kith, viewer).roster(campaignId)
    return !roster.some(seat => seat.mine && seat.role === 'player')
  } catch (error) {
    return refused(error)
  }
}

/**
 * Says the pilot a player plays in the Campaign now, or that they play none;
 * false when it is still to say: Kith did not take it, or hides the Campaign.
 * `linked` runs before Kith is asked, for a Campaign on Kith at all.
 *
 * Kith keeps one pilot of this site's per player of a campaign, so only the
 * Campaign it seats its players in speaks (`gameFor`). Of several linked by hand
 * to one, with none of them Kith's, each puts its own on and none takes one off,
 * since it may be another's; one left alone
 * by the other's end says its own as its pages open. Somebody who comes off the Campaign comes off
 * Kith's too, pilot and all (`./kithLeaves.ts`).
 */
export async function tellPilot(
  deps: { db: SharedDb; kith: KithBinding | undefined; linked: () => Promise<void> },
  { gameId, person }: { gameId: string; person: string },
  shown: PilotShown | null
): Promise<boolean> {
  const { db, kith } = deps
  if (kith === undefined) return true
  const link = await db
    .prepare('select kith_campaign_id from kith_links where game_id = ?1')
    .bind(gameId)
    .first<{ kith_campaign_id: string }>()
  if (link === null) return true
  await deps.linked()
  if (await isAway(db, gameId)) return false
  const game = await gameFor(db, link.kith_campaign_id)
  if (game === null || (game !== 'ambiguous' && game.gameId !== gameId)) return true
  if (game === 'ambiguous' && shown === null) return true
  const viewer = await outwardName(db, person)
  if (!(await kithKnows(db, viewer))) return true
  if (shown === null) return takenOff(kith, viewer, link.kith_campaign_id)
  return (
    (await syncKithSeat(kith, viewer, link.kith_campaign_id, shown)) ||
    seatless(kith, viewer, link.kith_campaign_id)
  )
}
