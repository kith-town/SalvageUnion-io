/**
 * useSurvivors: the viewer's living pilots still in the Campaign this one
 * follows (`follows`, its Kith side's word), each with the mech assigned to
 * them, for a new Campaign to offer to bring along.
 */

import { pilotLabel } from 'game-domain/pilotLabel'
import { pilotStatus } from 'game-domain/rules/crewStatus'
import { useCrawlers, useOwnUnits } from '../../lib/entities'
import { useUnits } from '../../replica/units'
import type { BringChoice } from './addFromTrainingBay.model'
import { bringChoices } from './addFromTrainingBay.model'

export function useSurvivors(follows: string | undefined): BringChoice[] {
  const pilots = useOwnUnits('pilot')
  const mechs = useOwnUnits('mech')
  const crawler = useCrawlers().find(c => c.gameId === follows) ?? null
  const softLinks = useUnits(s => s.softLinks)
  if (follows === undefined) return []
  return bringChoices({
    pilots: pilots
      .filter(p => p.gameId === follows && !pilotStatus(p, crawler, false).dead)
      .map(p => ({ ...p, label: pilotLabel(p) })),
    mechs,
    crawlers: [],
    softLinks,
    crawler: false,
    from: follows
  }).pilots
}
