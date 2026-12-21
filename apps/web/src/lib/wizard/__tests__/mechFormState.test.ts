/** Unit tests for the mech wizard form-state mappers. */
import { describe, expect, it } from 'bun:test'
import { mechMaxCargo } from 'salvageunion-reference/rules'
import {
  EMPTY_MECH_FORM_STATE,
  leftoverScrapSplit,
  mechFormToCreateInput,
  mechFormToUpdatePatch,
  withLeftoverScrap
} from '../mechFormState'

describe('mechFormToUpdatePatch', () => {
  it('trims the name', () => {
    const patch = mechFormToUpdatePatch({
      ...EMPTY_MECH_FORM_STATE,
      name: '  Iron Fist  ',
      chassisName: 'mule'
    })
    expect(patch.name).toBe('Iron Fist')
  })

  it('records the chassis pattern it started from as a ref; a custom build records none', () => {
    const form = { ...EMPTY_MECH_FORM_STATE, chassisName: 'mule' }
    expect(
      mechFormToUpdatePatch({ ...form, patternName: 'Hauler Pattern' }).startingPatternRef
    ).toBe('hauler')
    expect(mechFormToUpdatePatch({ ...form, patternName: 'Iron Fist' }).startingPatternRef).toBe(
      undefined
    )
    expect(
      mechFormToUpdatePatch({ ...form, patternName: '   ' }).startingPatternRef
    ).toBeUndefined()
  })
})

describe('mechFormToCreateInput', () => {
  it("leaves a fresh mech's SP/EP/Heat unset, so they read as its derived maxima", () => {
    const input = mechFormToCreateInput({
      ...EMPTY_MECH_FORM_STATE,
      name: 'Iron Fist',
      chassisName: 'mule'
    })
    expect(input.schemaVersion).toBe(1)
    expect(input.chassisRef).toBe('mule')
    expect(input).not.toHaveProperty('currentSP')
    expect(input).not.toHaveProperty('currentEP')
    expect(input).not.toHaveProperty('currentHeat')
    expect(input.conditions).toEqual([])
  })

  it('grants no partners to a chassis whose ability does not field a drone', () => {
    const input = mechFormToCreateInput({
      ...EMPTY_MECH_FORM_STATE,
      name: 'Iron Fist',
      chassisName: 'mule'
    })
    // Absent, not an empty array — the field only exists when it means something.
    expect(input).not.toHaveProperty('partners')
  })

  it('seeds the drone a chassis ability grants, kitted by the chosen pattern', () => {
    // A Little Sestra comes with its Sestra Drone: the build creates the
    // partner, or it is silently dropped.
    const input = mechFormToCreateInput({
      ...EMPTY_MECH_FORM_STATE,
      name: 'Custos',
      chassisName: 'little-sestra',
      patternName: 'Surveyor'
    })
    expect(input.partners).toHaveLength(1)
    const [drone] = input.partners ?? []
    expect(drone?.hostRef).toBe('sestra-drone')
    expect(drone?.hostSchema).toBe('drones')
    expect(drone?.id).toBeTruthy()
    expect(drone?.systems).toContain('long-barrelled-green-laser')
    // Integrated hardware rides along with the pattern's picks.
    expect(drone?.systems).toContain('hover-locomotion-system')
  })

  it('seeds all FOUR of Big Brother/DronTek, each under its own instance name', () => {
    const input = mechFormToCreateInput({
      ...EMPTY_MECH_FORM_STATE,
      name: 'Panopticon',
      chassisName: 'big-brother',
      patternName: 'DronTek'
    })
    expect(input.partners).toHaveLength(4)
    expect((input.partners ?? []).map(p => p.name)).toEqual([
      'Shield Drone',
      'Anti-Missile Drone',
      'Fire Support Drone',
      'Minelayer Drone'
    ])
    // Distinct ids, or they would collide in the host's array.
    expect(new Set((input.partners ?? []).map(p => p.id)).size).toBe(4)
  })
})

describe('withLeftoverScrap (r2 E7, r3 F1)', () => {
  it('carries unspent Scrap in the hold as one Tech 1 line', () => {
    const form = withLeftoverScrap({ ...EMPTY_MECH_FORM_STATE, chassisName: 'mule' }, 6)
    expect(form.cargoLots).toHaveLength(1)
    expect(form.cargoLots[0]).toMatchObject({
      kind: 'bulk',
      cat: 'SCRAP',
      tl: 1,
      qty: 6,
      name: 'Tech 1 Scrap'
    })
    expect(mechFormToCreateInput(form).cargoLots).toEqual(form.cargoLots)
  })

  it('adds nothing when it is all spent', () => {
    expect(withLeftoverScrap(EMPTY_MECH_FORM_STATE, 0)).toBe(EMPTY_MECH_FORM_STATE)
    expect(withLeftoverScrap(EMPTY_MECH_FORM_STATE, -2)).toBe(EMPTY_MECH_FORM_STATE)
  })

  it('fills the hold only to its free Cargo Slots, and the rest is the crawler’s (Core Book p.246)', () => {
    const cap = mechMaxCargo({ chassisRef: 'mazona', systems: [], modules: [] })
    expect(cap).toBeGreaterThan(0)
    const form = { ...EMPTY_MECH_FORM_STATE, chassisName: 'mazona' }
    expect(leftoverScrapSplit(form, cap + 10)).toEqual({ stowed: cap, banked: 10 })
    const made = withLeftoverScrap(form, cap + 10)
    expect(made.cargoLots.map(lot => lot.units)).toEqual([cap])
  })

  it('counts what the hold already carries, and a full hold takes none', () => {
    const cap = mechMaxCargo({ chassisRef: 'mazona', systems: [], modules: [] })
    const carried = withLeftoverScrap({ ...EMPTY_MECH_FORM_STATE, chassisName: 'mazona' }, cap)
    expect(leftoverScrapSplit(carried, 4)).toEqual({ stowed: 0, banked: 4 })
    expect(withLeftoverScrap(carried, 4)).toBe(carried)
  })

  it('with no chassis yet nothing is stowed', () => {
    expect(leftoverScrapSplit(EMPTY_MECH_FORM_STATE, 5)).toEqual({ stowed: 0, banked: 5 })
  })
})
