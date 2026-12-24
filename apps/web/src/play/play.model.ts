/** The store a unit's changes are written through, and which pilots are in a Campaign. */

import { containerOf } from 'game-domain/container'
import type { Pilot } from 'game-domain/schemas/pilot'
import type { UnitsState } from '../replica/units'

/** The store surface a unit's rules writes go through: injectable, so a test can assert the patches. */
export type PlayStore = Pick<UnitsState, 'get' | 'update' | 'transfer'>

/** The viewer's own pilots in one Game. */
export function gamePilots(pilots: readonly Pilot[], gameId: string): Pilot[] {
  return pilots.filter(pilot => {
    const container = containerOf(pilot)
    return container.kind === 'game' && container.gameId === gameId
  })
}
