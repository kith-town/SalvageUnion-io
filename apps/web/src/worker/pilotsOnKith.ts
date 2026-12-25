/** A Campaign's players and their pilots, as Kith.town asks for them (`./shared/kithPlayed.ts`). */

import { publicPath } from 'game-domain/entityKinds'
import { pilotLabelOf } from 'game-domain/pilotLabel'
import { SITE_URL } from '../lib/siteUrl'
import type { GameStore } from '../rooms/game/store'
import { pilotIsDead } from '../rooms/vitals'

/** A pilot as Kith.town shows it: its name, and its sheet when shared. */
type PilotShown = { name: string; sheetUrl: string | null }

/** The pilot a player plays here, as Kith.town shows it: their first alive with a name. */
function pilotShown(store: GameStore, person: string): PilotShown | null {
  for (const pilot of store.units('pilot')) {
    if (pilot.ownerId !== person) continue
    const name = pilotLabelOf(pilot.body)
    if (name === null || pilotIsDead(store, pilot)) continue
    const sheetUrl = pilot.publicRead ? `${SITE_URL}${publicPath('pilot', pilot.id, name)}` : null
    return { name, sheetUrl }
  }
  return null
}

/** Who plays which pilot now, by their name here; null once the Campaign is gone. */
export function pilotsShown(store: GameStore): (PilotShown & { person: string })[] | null {
  if (store.game() === null) return null
  return store.members().flatMap(({ userId: person }) => {
    const shown = pilotShown(store, person)
    return shown === null ? [] : [{ person, ...shown }]
  })
}
