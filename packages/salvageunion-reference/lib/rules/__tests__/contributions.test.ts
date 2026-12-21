/**
 * Ability contributions (ADR-029).
 *
 * These four abilities state a flat stat change in their rules text and, until
 * this landed, the schema could not express it at all — so the numbers on the
 * sheet were simply wrong for any pilot holding them. The assertions below run
 * against the REAL dataset, so a regression in the data fails here.
 */

import { describe, expect, it } from 'bun:test'
import { computeMechCapacity } from '../capacity'
import { abilityContributions, resolveAmount, sumContributions } from '../contributions'
import {
  mechMaxCargoParts,
  mechMaxHeatParts,
  mechMaxSPParts,
  pilotMaxHPParts
} from '../derivedStats'

describe('resolveAmount', () => {
  it('passes a plain integer through', () => {
    expect(resolveAmount(4)).toBe(4)
  })

  it('resolves 3+X against a tech level (Beefcake)', () => {
    expect(resolveAmount({ flat: 3, perTechLevel: 1 }, 4)).toBe(7)
  })

  it('under-counts visibly rather than guessing when the tech level is unknown', () => {
    expect(resolveAmount({ flat: 3, perTechLevel: 1 })).toBe(3)
  })
})

describe('ability contributions resolve from the real dataset', () => {
  it('Bionic Legs grants the pilot +2 Max HP', () => {
    const found = abilityContributions(['bionic-legs'], 'pilot', 'maxHp')
    expect(sumContributions(found)).toBe(2)
    expect(found[0]?.source).toBe('Bionic Legs')
  })

  it('Bionic Arms grants the pilot +2 Max HP', () => {
    expect(sumContributions(abilityContributions(['bionic-arms'], 'pilot', 'maxHp'))).toBe(2)
  })

  it('two HP abilities stack across different abilities', () => {
    const both = abilityContributions(['bionic-arms', 'bionic-legs'], 'pilot', 'maxHp')
    expect(both).toHaveLength(2)
    expect(sumContributions(both)).toBe(4)
  })

  it('Beefcake targets the PILOT and the PILOTED MECH from one record', () => {
    expect(sumContributions(abilityContributions(['beefcake'], 'pilot', 'maxHp'))).toBe(2)
    expect(sumContributions(abilityContributions(['beefcake'], 'pilot', 'inventorySlots'))).toBe(4)
    expect(
      sumContributions(abilityContributions(['beefcake'], 'pilotedMech', 'cargoCapacity'))
    ).toBe(6)
  })

  it("Beefcake's Max SP scales with the mech's tech level (3+X)", () => {
    const atTl1 = abilityContributions(['beefcake'], 'pilotedMech', 'structurePoints', 1)
    const atTl5 = abilityContributions(['beefcake'], 'pilotedMech', 'structurePoints', 5)
    expect(sumContributions(atTl1)).toBe(4)
    expect(sumContributions(atTl5)).toBe(8)
  })

  it('Modular Face Implant grants the pilot a Module Slot', () => {
    expect(
      sumContributions(abilityContributions(['modular-face-implant'], 'pilot', 'moduleSlots'))
    ).toBe(1)
  })

  it('an unresolvable ability ref contributes 0 rather than throwing', () => {
    expect(abilityContributions(['no-such-ability'], 'pilot', 'maxHp')).toEqual([])
  })

  it('a contribution is only returned for its own target and stat', () => {
    expect(abilityContributions(['beefcake'], 'pilot', 'structurePoints')).toEqual([])
    expect(abilityContributions(['bionic-legs'], 'pilotedMech', 'maxHp')).toEqual([])
  })
})

describe('contributions reach the derived maxima', () => {
  it('a pilot holding Bionic Legs has 12 Max HP, not 10', () => {
    expect(pilotMaxHPParts({ abilities: ['bionic-legs'] }).total).toBe(12)
    expect(pilotMaxHPParts({}).total).toBe(10)
  })

  it('Beefcake raises the piloted mech, and the mech alone cannot know it', () => {
    const mech = { chassisRef: 'no-such-chassis' }
    const chassis = { cargoCapacity: 6 }
    // Without the piloting context the mech derives its own cargo only.
    expect(mechMaxCargoParts(mech, chassis).total).toBe(6)
    // With it, Beefcake's +6 applies.
    expect(mechMaxCargoParts(mech, chassis, { abilities: ['beefcake'] }).total).toBe(12)
  })

  it("the mech's tech level drives Beefcake's SP scaling", () => {
    const mech = { chassisRef: 'no-such-chassis' }
    const chassis = { structurePoints: 20 }
    expect(mechMaxSPParts(mech, chassis, { abilities: ['beefcake'], techLevel: 4 }).total).toBe(27)
  })
})

describe("Beefcake's four contributions each reach a real consumer", () => {
  // Beefcake was the record that motivated the whole model, and it is the one
  // most easily half-wired: two of its four contributions target the PILOT and
  // two target the PILOTED MECH, so a surface that forgets the piloting context
  // silently under-counts rather than failing.
  const BEEFCAKE = ['beefcake']

  it('pilot Max HP +2', () => {
    expect(pilotMaxHPParts({ abilities: BEEFCAKE }).total).toBe(12)
  })

  it('pilot Inventory +4 is declared (consumed by pilotInventoryCapacity)', () => {
    expect(sumContributions(abilityContributions(BEEFCAKE, 'pilot', 'inventorySlots'))).toBe(4)
  })

  it('piloted mech Cargo +6', () => {
    const mech = { chassisRef: 'no-such-chassis' }
    expect(mechMaxCargoParts(mech, { cargoCapacity: 6 }, { abilities: BEEFCAKE }).total).toBe(12)
  })

  it('piloted mech Max SP 3+X, and X is the MECH tech level not the pilot', () => {
    const mech = { chassisRef: 'no-such-chassis' }
    const chassis = { structurePoints: 20 }
    expect(mechMaxSPParts(mech, chassis, { abilities: BEEFCAKE, techLevel: 1 }).total).toBe(24)
    expect(mechMaxSPParts(mech, chassis, { abilities: BEEFCAKE, techLevel: 6 }).total).toBe(29)
  })

  it('a mech with no piloting context gets NONE of it — the under-count to guard', () => {
    const mech = { chassisRef: 'no-such-chassis' }
    expect(mechMaxSPParts(mech, { structurePoints: 20 }).total).toBe(20)
    expect(mechMaxCargoParts(mech, { cargoCapacity: 6 }).total).toBe(6)
  })
})

describe('named sources stay attributable', () => {
  // The provenance panel labels `installed` as "Installed systems & modules".
  // Folding an ability's contribution into that number made the panel attribute
  // Beefcake's bonus to installed hardware — a provenance feature lying about
  // provenance. Named contributions therefore ride `sources`, never `installed`.
  it('an ability contributes nothing to a stat it does not name', () => {
    const mech = { chassisRef: 'no-such-chassis', systems: ['heat-sink'] }
    const chassis = { heatCapacity: 5 }
    const parts = mechMaxHeatParts(mech, chassis, { abilities: ['beefcake'] })
    // Heat Sink is real installed hardware and so a NAMED source, not the
    // anonymous `installed` slot; Beefcake contributes no heat at all.
    expect(parts.installed).toBe(0)
    expect(parts.sources.map(s => [s.source, s.amount])).toEqual([['Heat Sink', 1]])
    expect(parts.total).toBe(6)
  })

  it('a piloted-mech contribution arrives as a NAMED source, not as installed', () => {
    const mech = { chassisRef: 'no-such-chassis' }
    const chassis = { structurePoints: 20 }
    const parts = mechMaxSPParts(mech, chassis, { abilities: ['beefcake'], techLevel: 4 })
    expect(parts.installed).toBe(0)
    expect(parts.sources).toHaveLength(1)
    expect(parts.sources[0]?.source).toBe('Beefcake')
    expect(parts.sources[0]?.amount).toBe(7)
    // and the total still adds up
    expect(parts.derived).toBe(27)
  })

  it('a pilot ability is named while the injury penalty stays anonymous', () => {
    const parts = pilotMaxHPParts({
      abilities: ['bionic-legs'],
      injuries: [{ severity: 'minor', note: '' }]
    })
    expect(parts.installed).toBe(-1) // the injury
    expect(parts.sources.map(s => s.source)).toEqual(['Bionic Legs'])
    expect(parts.total).toBe(11) // 10 − 1 + 2
  })
})

describe('activated contributions — manual expiry (F1)', () => {
  // Salvage Union states real durations ("lasts for 1 hour"), but the app has no
  // play clock: inventing one would put wall-time into the data layer and make a
  // sheet's numbers change while nobody is looking. The table keeps time, the
  // app keeps state — so an activated effect applies only while switched on.
  const mech = { chassisRef: 'no-such-chassis', modules: ['hull-magnetiser'] }
  const chassis = { cargoCapacity: 6, systemSlots: 15 }

  it('an activated ability contributes NOTHING while switched off', () => {
    expect(
      sumContributions(abilityContributions(['squeeze-it-in'], 'pilotedMech', 'cargoCapacity'))
    ).toBe(0)
  })

  it('and contributes once switched on', () => {
    const on = abilityContributions(['squeeze-it-in'], 'pilotedMech', 'cargoCapacity', undefined, {
      'squeeze-it-in': true
    })
    expect(sumContributions(on)).toBe(4)
    expect(on[0]?.source).toBe('Squeeze it in')
  })

  it('a permanent contribution is unaffected by the active map', () => {
    expect(
      sumContributions(abilityContributions(['bionic-legs'], 'pilot', 'maxHp', undefined, {}))
    ).toBe(2)
  })

  it("Hull Magnetiser resolves its amount FROM the mech's System Slot Value", () => {
    // "increases your Mech's Cargo Capacity by its System Slot Value" — a number
    // that changes with the chassis, so it cannot be written as a constant.
    const off = mechMaxCargoParts(mech, chassis)
    expect(off.total).toBe(6)

    const on = mechMaxCargoParts(mech, chassis, { active: { 'hull-magnetiser': true } })
    expect(on.total).toBe(6 + 15)
    expect(on.sources[0]?.source).toBe('Hull Magnetiser')
  })

  it("System Slot Value is the bare chassis's, while the slot budget adds the heads", () => {
    // A multi-headed chassis's heads widen what it can mount, never its System
    // Slot Value. The Cerberus: 5 bare, 41 in all.
    const cerberus = { chassisRef: 'cerberus', modules: ['hull-magnetiser'] }
    const off = mechMaxCargoParts(cerberus)
    const on = mechMaxCargoParts(cerberus, undefined, { active: { 'hull-magnetiser': true } })
    expect(on.total - off.total).toBe(5)
    expect(computeMechCapacity({ ...cerberus, systems: [], modules: [] }).systemSlotsMax).toBe(41)
  })

  it('a fromStat amount with no stat available resolves to 0, never a guess', () => {
    const on = mechMaxCargoParts(
      mech,
      { cargoCapacity: 6 },
      { active: { 'hull-magnetiser': true } }
    )
    expect(on.total).toBe(6)
  })
})
