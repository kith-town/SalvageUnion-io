/**
 * r4 A5 (SB4-09): at 0 SP nothing said a Critical Damage roll was due, and
 * the change was not on the Feed. A vital that reaches 0 writes a Feed line
 * and leads the table's strip with a button that rolls its table, until the
 * roll lands (r7 A1, LG7-13: it was a toast that left on its own); off Play,
 * a toast says it; any other change is quiet.
 */
import { describe, expect, test } from 'bun:test'
import type { Mech } from 'game-domain/schemas/mech'
import type { Pilot } from 'game-domain/schemas/pilot'
import { isDown, zeroUnit, zeroVitalTable } from '../zeroVital.model'

const mech = { kind: 'mech', unit: { id: 'm-zero', name: 'Rig', chassisRef: 'mule' } } as const
const pilot = {
  kind: 'pilot',
  unit: { id: 'p-zero', name: 'Vex Marlow', callsign: 'Hex' }
} as const

describe('a vital at 0 says what happens next', () => {
  test('which table: Critical Damage for a Mech’s SP, Critical Injury for a Pilot’s HP, none else', () => {
    expect(zeroVitalTable(mech, 'currentSP')).toEqual({ label: 'SP', table: 'Critical Damage' })
    expect(zeroVitalTable(pilot, 'currentHP')).toEqual({ label: 'HP', table: 'Critical Injury' })
    expect(zeroVitalTable(mech, 'currentEP')).toBeNull()
    expect(zeroVitalTable(pilot, 'currentAP')).toBeNull()
  })

  test('Down is a vital at 0; an unset one reads full', () => {
    expect(isDown(0)).toBe(true)
    expect(isDown(3)).toBe(false)
    expect(isDown(null)).toBe(false)
    expect(isDown(undefined)).toBe(false)
  })

  test('the unit is read from the store; a crawler has no such roll', () => {
    const store = {
      get: (kind: 'pilot' | 'mech', id: string) =>
        kind === 'mech' && id === 'm-zero' ? (mech.unit as unknown as Mech) : (null as Pilot | null)
    }
    expect(zeroUnit(store, 'mech', 'm-zero')?.kind).toBe('mech')
    expect(zeroUnit(store, 'pilot', 'nobody')).toBeNull()
    expect(zeroUnit(store, 'crawler', 'c1')).toBeNull()
  })
})
