/**
 * A vital that reaches 0 says what happens next (r4 A5): a Mech at 0 SP rolls
 * on Critical Damage (a Bio-Chassis on its own Damage table), a Pilot at 0 HP
 * on Critical Injury. A toast says so; the roll is made on the unit's own
 * sheet, and what it does is the table's to play (ADR-007).
 *
 * A unit at 0 is Down (`isDown`).
 */

import { pilotCallsign } from 'game-domain/pilotLabel'
import { mechHasCondition } from 'game-domain/rules/crewStatus'
import type { Mech } from 'game-domain/schemas/mech'
import type { Pilot } from 'game-domain/schemas/pilot'
import { damageTableName, overloadTableOf, resolveChassisRef } from 'salvageunion-reference/rules'
import { toast } from '../components/index'
import { playCopy } from '../messages/play'
import { CRITICAL_INJURY_TABLE } from './tables.model'

/** Whether a vital stands at 0: a unit Down (r5 A1). An unset one reads full. */
export function isDown(current: number | null | undefined): boolean {
  return current === 0
}

/** The unit a vital belongs to, as far as the notice needs it. */
type ZeroUnit =
  | { kind: 'mech'; unit: Pick<Mech, 'id' | 'name' | 'chassisRef'> }
  | { kind: 'pilot'; unit: Pick<Pilot, 'id' | 'name' | 'callsign'> }

/** The unit of `kind` and `id` as a store holds it, for the notice; null for a crawler or a unit not held. */
export function zeroUnit(
  store: { get: (kind: 'pilot' | 'mech', id: string) => Pilot | Mech | null | undefined },
  kind: string,
  id: string
): ZeroUnit | null {
  if (kind !== 'pilot' && kind !== 'mech') return null
  const unit = store.get(kind, id)
  if (!unit) return null
  return kind === 'mech' ? { kind, unit: unit as Mech } : { kind, unit: unit as Pilot }
}

/** The table a vital at 0 rolls on, and the vital's name; null for any other field. */
export function zeroVitalTable(
  at: ZeroUnit,
  field: string
): { label: string; table: string } | null {
  if (at.kind === 'mech' && field === 'currentSP')
    return {
      label: 'SP',
      table: damageTableName(overloadTableOf(resolveChassisRef(at.unit.chassisRef)))
    }
  if (at.kind === 'pilot' && field === 'currentHP')
    return { label: 'HP', table: CRITICAL_INJURY_TABLE }
  return null
}

const toastId = (unitId: string, field: string) => `zero:${unitId}:${field}`

/**
 * Say a vital has just reached 0. A change that does not end at 0, or started
 * there, says nothing; one that raises it takes what was said back.
 */
export function zeroVitalNotice(
  at: ZeroUnit | null,
  field: string,
  from: number,
  to: number
): void {
  const due = at === null ? null : zeroVitalTable(at, field)
  if (at === null || due === null) return
  const id = toastId(at.unit.id, field)
  if (to > 0) toast.dismiss(id)
  else if (from > 0)
    toast(playCopy('reachedZero', { name: unitName(at), label: due.label, table: due.table }), {
      id,
      duration: 20000
    })
}

const unitName = (at: ZeroUnit): string =>
  at.kind === 'pilot' ? pilotCallsign(at.unit) : at.unit.name

/** Whether the mech can act at all: not Down, Destroyed, nor Shut down, which "cannot be used in any way". */
export function mechCanAct(mech: Mech): boolean {
  return !(
    isDown(mech.currentSP) ||
    mechHasCondition(mech, 'Shutdown') ||
    mechHasCondition(mech, 'Destroyed')
  )
}
