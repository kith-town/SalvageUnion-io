/**
 * `KithSite.characters`: who plays which pilot in a Campaign linked to Kith.town, read as Kith.town
 * shows it (Jrvs, Dec 25 2026: "rather than a sync, a live read"). The Campaign's room says.
 */

import type { PlayedCharacter } from 'kithtown/kith/worker'
import { charactersOf } from 'kithtown/kith/worker'
import type { GameRoomStub } from '../roomStubs'
import type { SharedDb } from './db'
import { isAway } from './kithAway'
import { kithKnows } from './kithSeats'
import { outwardName } from './people'

/** Throws when it can't say: an empty answer would tell Kith.town that nobody has a pilot. */
export async function characters(
  deps: { db: SharedDb; game: (gameId: string) => Pick<GameRoomStub, 'pilotsShown'> },
  input: unknown
): Promise<{ characters: PlayedCharacter[] }> {
  const { db, game } = deps
  const asked = charactersOf(input)
  if (asked === null) throw new Error('ill-formed')
  const linked = await db
    .prepare('select 1 from kith_links where game_id = ?1 and kith_campaign_id = ?2')
    .bind(asked.siteCampaignId, asked.kithCampaignId)
    .first()
  if (linked === null) throw new Error('no such campaign here')
  // Hidden with Kith.town's, its pilots are in their players' Builders until it is shown again.
  if (await isAway(db, asked.siteCampaignId)) throw new Error('its pilots are away')
  const pilots = await game(asked.siteCampaignId).pilotsShown()
  if (pilots === null) throw new Error('its room has no campaign')
  const found = await Promise.all(
    pilots.map(async ({ person, ...shown }) => {
      const name = await outwardName(db, person)
      return (await kithKnows(db, name)) ? [{ person: name, ...shown }] : []
    })
  )
  return { characters: found.flat() }
}
