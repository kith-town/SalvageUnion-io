/**
 * Asks for a Critical roll still owed by the viewer's own units
 * (`owedCriticalNotice`): as Play opens on one at 0 (a reload, another
 * device), and as one falls, rises or has its roll made on another screen.
 */

import { pilotLabel } from 'game-domain/pilotLabel'
import { mechHasCondition } from 'game-domain/rules/crewStatus'
import { useEffect } from 'react'
import { useOwnUnits } from '../lib/entities/entities'
import { useUnits } from '../replica/units'
import { useEntityLog } from '../replica/useEntityLog'
import type { TableEvent } from '../rooms/game/tableEvent'
import { vitalNow } from './vitalWrites.model'
import type { OwedEvidence } from './zeroVital.model'
import { isDown, owedCriticalNotice, unitRisen, zeroUnit } from './zeroVital.model'

const NO_ROWS: OwedEvidence['log'] = []

/** Whether a press still on its way takes the vital to 0: the rise seen is older than that fall. */
const falling = (id: string, field: string) => vitalNow(`${id}:${field}`, 1) === 0

export function useOwedCritical(
  /** The viewer's own units on this screen, by id; null for one not theirs to roll for. */
  own: { pilot: string | null; mech: string | null },
  /** The table's events: empty solo, null while a Game's are on their way. */
  events: readonly TableEvent[] | null,
  on: boolean
): void {
  const units = useUnits()
  const pilot = own.pilot === null ? null : units.get('pilot', own.pilot)
  const held = own.mech === null ? null : units.get('mech', own.mech)
  // Destroyed, its Critical Damage has been.
  const mech = held && !mechHasCondition(held, 'Destroyed') ? held : null
  // A roll's line names its Pilot, not the Mech: with another of theirs Down too, it proves neither.
  const twoDown = useOwnUnits('mech').some(m => m.id !== own.mech && isDown(m.currentSP))
  const pilotDown = pilot ? isDown(pilot.currentHP) : null
  const mechDown = mech ? isDown(mech.currentSP) : null
  // Each log is read only while its unit is Down; until it comes, a roll seen counts.
  const pilotLog = useEntityLog('pilot', pilot && pilotDown ? pilot.id : '')
  const mechLog = useEntityLog('mech', mech && mechDown ? mech.id : '')
  // Only as it rises: a fall this screen just wrote says itself before the unit holds it.
  useEffect(() => {
    if (own.pilot !== null && pilotDown === false && !falling(own.pilot, 'currentHP'))
      unitRisen(zeroUnit(useUnits.getState(), 'pilot', own.pilot), 'currentHP')
  }, [own.pilot, pilotDown])
  useEffect(() => {
    if (own.mech !== null && mechDown === false && !falling(own.mech, 'currentSP'))
      unitRisen(zeroUnit(useUnits.getState(), 'mech', own.mech), 'currentSP')
  }, [own.mech, mechDown])
  // biome-ignore lint/correctness/useExhaustiveDependencies: a unit is read through its id and its vital
  useEffect(() => {
    if (!on || events === null || !pilot) return
    const roller = pilotLabel(pilot)
    const store = useUnits.getState()
    owedCriticalNotice(zeroUnit(store, 'pilot', pilot.id), 'currentHP', pilot.currentHP, {
      log: pilotLog ?? NO_ROWS,
      events,
      roller
    })
    if (mech)
      owedCriticalNotice(zeroUnit(store, 'mech', mech.id), 'currentSP', mech.currentSP, {
        log: mechLog ?? NO_ROWS,
        events: twoDown ? [] : events,
        roller
      })
  }, [on, events, pilot?.id, mech?.id, pilotDown, mechDown, twoDown, pilotLog, mechLog])
}
