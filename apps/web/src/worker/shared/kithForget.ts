/**
 * A deleted account's pilots come off their Kith.town seats (Jrvs, Dec 22):
 * this site's only, and the seats stay. Kith tells them by where they were
 * saved from; the names are for one saved before it kept that.
 */

import { pilotLabelOf } from 'game-domain/pilotLabel'
import type { KithBinding } from 'kithtown/client'
import { forgetKithCharacters, KithRefusal } from 'kithtown/kith/worker'
import { RoomRefusal } from '../../rooms/refusal'

const KITH_AWAY =
  'Kith.town can’t be reached just now, so your Pilots could not come off your seats there. Nothing was deleted: try again in a moment.'

/** What a seat calls each of these pilots. */
export const pilotNames = (bodies: readonly unknown[]): string[] =>
  bodies.flatMap(body => pilotLabelOf(body as never)?.trim() || [])

/** Take them off, or refuse in words while Kith can't be asked: nothing here has gone yet. */
export async function takeOffKith(
  kith: KithBinding | undefined,
  discordId: string,
  names: readonly string[]
): Promise<void> {
  try {
    await forgetKithCharacters(kith, discordId, names)
  } catch (error) {
    if (!(error instanceof KithRefusal)) throw error
    console.warn('[kith] a deleted account’s pilots stayed on Kith.town', error)
    throw new RoomRefusal(KITH_AWAY)
  }
}
