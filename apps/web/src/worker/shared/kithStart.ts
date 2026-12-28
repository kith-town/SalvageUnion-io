/**
 * Starting a Campaign needs Kith.town (kith.md §12): campaigns are kept there,
 * so whoever starts one links their account first, once, and none starts while
 * Kith.town isn't answering. The page asks (`kith.start`) before it shows New
 * Campaign; the calls that make a Game check again (`startOnKith`), so no page
 * can go round it. A Game Kith itself asks for (`KithSite.link`) is past
 * all this: it is on Kith.town already.
 *
 * A Mediator may pick a campaign they already run on Kith.town instead of a new
 * one. Kith notes the pick under the new Game's id before the Game is made, so one
 * it won't take makes nothing, and links the two just after (`KithSite.link`).
 */

import type { KithStart, KithStartRefusalCode } from 'kithtown/kith/worker'
import { KithStartRefusal } from 'kithtown/kith/worker'
import { RoomRefusal } from '../../rooms/refusal'
import type { CallDeps, Caller } from './gameCalls'
import { starterOf } from './kithChange'
import { kithOf } from './kithGames'

/** What starting a Campaign refuses with: the player's words. */
export const START_REFUSALS = {
  away: 'Kith.town isn’t answering just now. Campaigns are kept there, so you can’t start one until it’s back. Try again soon.',
  notLinked:
    'Campaigns are kept on Kith.town: reload this page, then link your account to start one.',
  unknown:
    'You have no open Kith.town account, and Campaigns are kept there. Sign in at kith.town, then sign out here and in again to start one.',
  notFree:
    'That campaign can’t be linked: you don’t run it on Kith.town, it has ended, or it is on a game site already.',
  already:
    'That campaign was started here a moment ago, from another choice. It’s with your Campaigns.',
  unsure: 'Kith.town couldn’t link that campaign just now, so nothing was started. Try again later.'
} as const satisfies Record<KithStartRefusalCode, string> & Record<string, string>

/** Kith's refusal of a start, in this site's words. */
const inOurWords = (error: unknown): unknown =>
  error instanceof KithStartRefusal ? new RoomRefusal(START_REFUSALS[error.code]) : error

/**
 * `kith.start`: whether they may start a Campaign, and what they could link it
 * to. `link` is their press of the dialog's button, kept unless Kith is away.
 */
export const kithStart = (
  deps: CallDeps,
  who: Caller,
  a: { link?: true | undefined }
): Promise<KithStart> =>
  kithOf(deps)
    .look(starterOf(who), { link: a.link === true })
    .catch(error => {
      throw inOurWords(error)
    })

/**
 * Make a Game, once they may: linked, with Kith answering, and the campaign
 * they picked (`picked`) noted there as this Game's. Nothing is made before
 * that, so nothing is ever undone. Kith links the Game when it is asked for its
 * side after the answer (`setUpAfter`), or by its own hourly sweep.
 */
export const startOnKith = (
  deps: CallDeps,
  who: Caller,
  picked: string | undefined,
  make: (gameId: string) => Promise<string>
): Promise<string> =>
  kithOf(deps)
    .start(starterOf(who), { siteCampaignId: deps.newId(), picked }, make)
    .catch(error => {
      throw inOurWords(error)
    })
