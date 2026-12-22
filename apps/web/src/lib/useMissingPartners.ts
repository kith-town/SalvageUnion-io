/**
 * Fields the companions a pilot's abilities grant and the record lacks
 * (`missingPartners`), once a surface that may write the pilot opens it: the
 * sheet, or Play. A pilot who learned Auto-Turret before the ability itself
 * fielded it gets the turret here, with nothing to press. Once per pilot and
 * page load, so an Undo that takes it back is not itself undone.
 */

import type { Pilot } from 'game-domain/schemas/pilot'
import { useEffect } from 'react'
import { LIVE_SHEET_TXN } from '../replica/provenance'
import type { UnitsStore } from '../replica/units'
import { inPartnerTurn } from './partnerTurn'
import { readReference } from './readReference'
import { missingPartners } from './rules/partnerGrants'
import { runWrite } from './runWrite'

/** The pilots seen to on this page. */
const fielded = new Set<string>()

export function useMissingPartners(pilot: Pilot | null, store: UnitsStore, writes: boolean) {
  useEffect(() => {
    if (pilot === null || !writes || fielded.has(pilot.id)) return
    const lacking = () => {
      const now = store.getState().get('pilot', pilot.id)
      return now && readReference('useMissingPartners', () => missingPartners(now), null)
    }
    if (!lacking()) return
    fielded.add(pilot.id)
    runWrite(() =>
      // In turn with Play's companion writes, on the list as they leave it.
      inPartnerTurn(pilot.id, async () => {
        const partners = lacking()
        if (partners) await store.getState().update('pilot', pilot.id, { partners }, LIVE_SHEET_TXN)
      }).catch((refused: unknown) => {
        // Not fielded after all: the next change to the pilot tries again.
        fielded.delete(pilot.id)
        throw refused
      })
    )
  }, [pilot, store, writes])
}
