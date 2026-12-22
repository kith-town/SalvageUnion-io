/** The player's pilot on their seat at the Game's Kith table (ADR-070). */

import { publicPath } from 'game-domain/entityKinds'
import { pilotLabelOf } from 'game-domain/pilotLabel'
import { syncKithSeat } from 'kithtown/kith/worker'
import { SITE_URL } from '../../lib/siteUrl'
import type { KithDeps } from './kith'
import type { Named } from './people'

/** The viewer's pilot in the Game, as Kith's roster shows it: its name, and its sheet when shared. */
async function pilotOf(
  deps: KithDeps,
  who: Named,
  gameId: string
): Promise<{ name: string; sheetUrl: string | null } | null> {
  const answer = await deps.game(gameId).act(who.person, 'units', undefined as never)
  if (!answer.ok || !Array.isArray(answer.value)) return null
  const pilot = (answer.value as { id: string; kind: string; ownerId?: string; body: unknown }[])
    .filter(u => u.kind === 'pilot' && u.ownerId === who.person)
    .map(u => ({ id: u.id, name: pilotLabelOf(u.body as never)?.trim() ?? '' }))
    .find(u => u.name !== '')
  if (pilot === undefined) return null
  const shared = await deps.db
    .prepare("select 1 as yes from public_sheets where kind = 'pilot' and app_id = ?1")
    .bind(pilot.id)
    .first<{ yes: number }>()
  return {
    name: pilot.name,
    sheetUrl: shared === null ? null : `${SITE_URL}${publicPath('pilot', pilot.id, pilot.name)}`
  }
}

/**
 * Put the viewer's pilot on their player's seat at the Kith table (Jrvs: "name
 * auto, sheet link if shared"), as the kit's `syncKithSeat` does: what Kith
 * holds is the record, and nothing goes on a GM's seat. Best effort: Kith refusing or away changes nothing here.
 */
export async function syncKithCharacter(
  deps: KithDeps,
  who: Named,
  gameId: string,
  campaignId: string
): Promise<void> {
  try {
    const pilot = await pilotOf(deps, who, gameId)
    if (pilot === null) return
    await syncKithSeat(deps.kith, who.discordId, campaignId, pilot)
  } catch (error) {
    console.warn('[kith] putting a pilot on its Kith seat failed', error)
  }
}
