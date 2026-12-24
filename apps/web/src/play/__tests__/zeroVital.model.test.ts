/**
 * r4 A5 (SB4-09): at 0 SP nothing said a Critical Damage roll was due. A vital
 * that reaches 0 says it in a toast; any other change is quiet.
 */
import { afterEach, describe, expect, test } from 'bun:test'
import type { Mech } from 'game-domain/schemas/mech'
import type { Pilot } from 'game-domain/schemas/pilot'
import { toast } from '../../components/index'
import { isDown, zeroUnit, zeroVitalNotice, zeroVitalTable } from '../zeroVital.model'

const mech = { kind: 'mech', unit: { id: 'm-zero', name: 'Rig', chassisRef: 'mule' } } as const
const pilot = {
  kind: 'pilot',
  unit: { id: 'p-zero', name: 'Vex Marlow', callsign: 'Hex' }
} as const

afterEach(() => toast.dismiss())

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
  test('reaching 0 says which table to roll; standing there says nothing more, and rising takes it back', () => {
    const said = (id: string) =>
      toast.getToasts().find(t => t.id === id) as { title?: unknown } | undefined
    zeroVitalNotice(mech, 'currentSP', 4, 1)
    zeroVitalNotice(mech, 'currentSP', 0, 0)
    zeroVitalNotice(null, 'currentSP', 4, 0)
    expect(said('zero:m-zero:currentSP')).toBeUndefined()
    zeroVitalNotice(mech, 'currentSP', 1, 0)
    expect(String(said('zero:m-zero:currentSP')?.title)).toContain('Critical Damage')
    zeroVitalNotice(pilot, 'currentHP', 2, 0)
    expect(String(said('zero:p-zero:currentHP')?.title)).toContain('Hex')
    zeroVitalNotice(mech, 'currentSP', 0, 2)
    expect(said('zero:m-zero:currentSP')).toBeUndefined()
  })
})
