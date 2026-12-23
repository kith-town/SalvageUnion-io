/**
 * Unit tests for downtime.ts — the Union Crawler Downtime Procedure
 * (Core Book p.227-228). Every reset is covered:
 * the Med Bay gate, mech restore/repair/recharge, pilot
 * heal/train/recharge, and the once-per-Downtime flag clears.
 *
 * Uses REAL reference data (systems/modules/equipment/crawler-bays) so the
 * Tech-Level repair gate and the Orbital Lance never-recharge exception are
 * pinned against the shipped dataset.
 */
import { describe, expect, it } from 'bun:test'
import { getEntitySlug, SalvageUnionReference } from 'salvageunion-reference'
import type { Crawler } from '../../schemas/crawler'
import type { Mech } from '../../schemas/mech'
import type { Pilot } from '../../schemas/pilot'
import type { DowntimeSteps, MedBayStatus } from '../downtime'
import {
  allDowntimeSteps,
  CHASSIS_DAMAGED_CONDITION,
  currentDowntimeStep,
  downtimeMechPatch,
  downtimePilotPatch,
  downtimeStepCount,
  downtimeStepNames,
  isUpkeepStep,
  mechBayStatus,
  medBayStatus,
  RESTORE_STEP_NAME,
  repairableItems,
  TRAIN_STEP_NAME,
  UPKEEP_STEP_NAME
} from '../downtime'

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

const NOW = '2026-07-01T00:00:00.000Z'

function makePilot(overrides: Partial<Pilot> = {}): Pilot {
  return {
    id: 'pilot-1',
    schemaVersion: 1,
    name: 'Ada',
    callsign: 'Wrench',
    classRef: 'engineer',
    abilities: [],
    equipment: [],
    motto: '',
    keepsake: '',
    appearance: '',
    background: '',
    conditions: [],
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides
  }
}

function makeMech(overrides: Partial<Mech> = {}): Mech {
  return {
    id: 'mech-1',
    schemaVersion: 1,
    name: 'Iron Fist',
    // Real TL1 chassis.
    chassisRef: 'mule',
    systems: [],
    modules: [],
    cargoLots: [],
    conditions: [],
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides
  }
}

function makeCrawler(overrides: Partial<Crawler> = {}): Crawler {
  return {
    id: 'crawler-1',
    schemaVersion: 1,
    name: 'Tin Lizzy',
    techLevel: 3,
    systems: [],
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides
  }
}

/** A fully-operational Med Bay at the given bands. */
function medBay(overrides: Partial<MedBayStatus> = {}): MedBayStatus {
  return {
    present: true,
    damaged: false,
    operational: true,
    healsMinor: true,
    healsMajor: true,
    ...overrides
  }
}

function noSteps(): DowntimeSteps {
  return {
    restoreMechs: false,
    repairItems: false,
    repairChassis: false,
    healPilots: false,
    healInjuries: false,
    trainPilots: false,
    rechargeUses: false,
    clearUsed: false
  }
}

// Real reference items with known Tech Levels.
const TL1_SYSTEM = '50-cal-machine-gun'
const TL1_MODULE = 'comms-module'
const ORBITAL_LANCE = 'orbital-lance-controller'

function findHighTlSystemSlug(minTl: number): string {
  const system = SalvageUnionReference.Systems.find(
    s => typeof s.techLevel === 'number' && s.techLevel >= minTl
  )
  if (!system) throw new Error(`No system at TL >= ${minTl} in reference data`)
  return getEntitySlug(system)
}

// ---------------------------------------------------------------------------
// medBayStatus
// ---------------------------------------------------------------------------

describe('the Downtime guide', () => {
  it('names its steps in order, from Tally Salvage to the next Salvage Run', () => {
    const names = downtimeStepNames()
    expect(names.length).toBe(downtimeStepCount())
    expect(names[0]).toBe('Tally Salvage')
    expect(names.at(-1)).toBe('Prepare for the next Salvage Run')
  })

  it('knows which step is Upkeep, and none while Downtime is not running', () => {
    const upkeep = downtimeStepNames().indexOf('Upkeep & Upgrade')
    expect(upkeep).toBeGreaterThan(-1)
    expect(isUpkeepStep(upkeep)).toBe(true)
    expect(isUpkeepStep(0)).toBe(false)
    expect(isUpkeepStep(null)).toBe(false)
    expect(isUpkeepStep(999)).toBe(false)
  })

  it('names the steps the app applies patches in', () => {
    for (const name of [RESTORE_STEP_NAME, TRAIN_STEP_NAME, UPKEEP_STEP_NAME]) {
      expect(downtimeStepNames()).toContain(name)
    }
  })

  it('clamps the current step to the guide, the first when unset', () => {
    const count = downtimeStepCount()
    expect(currentDowntimeStep(undefined)).toMatchObject({ index: 0, count, last: false })
    expect(currentDowntimeStep(-3).index).toBe(0)
    const end = currentDowntimeStep(999)
    expect(end).toMatchObject({ index: count - 1, last: true })
    expect(end.step?.name).toBe('Prepare for the next Salvage Run')
  })
})

describe('medBayStatus', () => {
  it('no Med Bay installed → nothing heals', () => {
    const status = medBayStatus(makeCrawler({ crawlerBays: [{ bayRef: 'mech-bay' }] }))
    expect(status.present).toBe(false)
    expect(status.operational).toBe(false)
    expect(status.healsMinor).toBe(false)
    expect(status.healsMajor).toBe(false)
  })

  it('damaged Med Bay → present but nothing heals (p.223)', () => {
    const status = medBayStatus(
      makeCrawler({
        techLevel: 6,
        crawlerBays: [{ bayRef: 'med-bay', condition: 'damaged' }]
      })
    )
    expect(status.present).toBe(true)
    expect(status.damaged).toBe(true)
    expect(status.operational).toBe(false)
    expect(status.healsMinor).toBe(false)
    expect(status.healsMajor).toBe(false)
  })

  it('bands by crawler Tech Level: 1-2 HP only, 3-4 +minor, 5-6 +major', () => {
    const bays: Crawler['crawlerBays'] = [{ bayRef: 'med-bay' }]
    const t2 = medBayStatus(makeCrawler({ techLevel: 2, crawlerBays: bays }))
    expect(t2.operational).toBe(true)
    expect(t2.healsMinor).toBe(false)
    expect(t2.healsMajor).toBe(false)

    const t3 = medBayStatus(makeCrawler({ techLevel: 3, crawlerBays: bays }))
    expect(t3.healsMinor).toBe(true)
    expect(t3.healsMajor).toBe(false)

    const t5 = medBayStatus(makeCrawler({ techLevel: 5, crawlerBays: bays }))
    expect(t5.healsMinor).toBe(true)
    expect(t5.healsMajor).toBe(true)
  })
})

// ---------------------------------------------------------------------------
// mechBayStatus (p.221)
// ---------------------------------------------------------------------------

describe('mechBayStatus', () => {
  it('intact Mech Bay → operational', () => {
    const status = mechBayStatus(makeCrawler({ crawlerBays: [{ bayRef: 'mech-bay' }] }))
    expect(status.present).toBe(true)
    expect(status.damaged).toBe(false)
    expect(status.operational).toBe(true)
  })

  it('damaged Mech Bay → present but not operational (p.221)', () => {
    const status = mechBayStatus(
      makeCrawler({ crawlerBays: [{ bayRef: 'mech-bay', condition: 'damaged' }] })
    )
    expect(status.present).toBe(true)
    expect(status.damaged).toBe(true)
    expect(status.operational).toBe(false)
  })

  it('no Mech Bay entry → not operational (surfaced, never silently restored)', () => {
    const status = mechBayStatus(makeCrawler({ crawlerBays: [{ bayRef: 'med-bay' }] }))
    expect(status.present).toBe(false)
    expect(status.operational).toBe(false)
  })
})

// ---------------------------------------------------------------------------
// repairableItems / downtimeMechPatch
// ---------------------------------------------------------------------------

describe('repairableItems', () => {
  it('repairs damaged items at TL ≤ crawler TL; blocks higher-TL and unresolvable refs', () => {
    const highTl = findHighTlSystemSlug(5)
    const mech = makeMech({
      systemConditions: {
        [TL1_SYSTEM]: 'damaged',
        [highTl]: 'damaged',
        'custom-widget': 'damaged'
      },
      moduleConditions: { [TL1_MODULE]: 'damaged' }
    })
    const result = repairableItems(mech, 3)
    expect(result.repairable.sort()).toEqual([TL1_SYSTEM, TL1_MODULE].sort())
    expect(result.blocked.sort()).toEqual([highTl, 'custom-widget'].sort())
  })

  it('never repairs destroyed items', () => {
    const mech = makeMech({ systemConditions: { [TL1_SYSTEM]: 'destroyed' } })
    const result = repairableItems(mech, 6)
    expect(result.repairable).toEqual([])
    expect(result.blocked).toEqual([])
  })

  it('flags the Chassis Damaged condition as repairable when chassis TL ≤ crawler TL', () => {
    const mech = makeMech({ conditions: [CHASSIS_DAMAGED_CONDITION] })
    expect(repairableItems(mech, 3).chassisRepairable).toBe(true)
    // Unresolvable chassis ref → never auto-repaired.
    const custom = makeMech({
      chassisRef: 'custom-chassis',
      conditions: [CHASSIS_DAMAGED_CONDITION]
    })
    expect(repairableItems(custom, 6).chassisRepairable).toBe(false)
  })
})

describe('downtimeMechPatch', () => {
  it('restores SP/EP to derived max and Heat to 0', () => {
    const mech = makeMech({ currentSP: 2, currentEP: 1, currentHeat: 4 })
    const patch = downtimeMechPatch(mech, undefined, 3, allDowntimeSteps())
    // Mule chassis: SP 12 (pinned against real data via derivedStats).
    expect(patch.currentSP).toBeDefined()
    expect(patch.currentSP).toBeGreaterThan(2)
    expect(patch.currentEP).toBeDefined()
    expect(patch.currentEP).toBeGreaterThan(1)
    expect(patch.currentHeat).toBe(0)
  })

  it('restores SP to the max the pilot raises: Beefcake (Mule, TL1: 12 + 3 + 1)', () => {
    const mech = makeMech({ currentSP: 2 })
    expect(downtimeMechPatch(mech, undefined, 3, allDowntimeSteps()).currentSP).toBe(12)
    expect(downtimeMechPatch(mech, ['beefcake'], 3, allDowntimeSteps()).currentSP).toBe(16)
  })

  it('skips a mech whose conditions say Destroyed, as it skips the flag', () => {
    const mech = makeMech({ currentSP: 2, conditions: ['destroyed'] })
    expect(downtimeMechPatch(mech, undefined, 3, allDowntimeSteps())).toEqual({})
  })

  // r7 D2 (SB7-14): a Heat Check's Shutdown and Vulnerable were carried into next week.
  it('Restore clears the Reactor’s Shutdown and Vulnerable, keeping other conditions', () => {
    const mech = makeMech({ conditions: ['Prone', 'Shutdown', 'vulnerable'] })
    expect(downtimeMechPatch(mech, undefined, 3, allDowntimeSteps()).conditions).toEqual(['Prone'])
    const blocked = downtimeMechPatch(mech, undefined, 3, allDowntimeSteps(), {
      operational: false
    })
    expect(blocked.conditions).toBeUndefined()
    const both = downtimeMechPatch(
      makeMech({ conditions: ['Shutdown', CHASSIS_DAMAGED_CONDITION] }),
      undefined,
      3,
      allDowntimeSteps()
    )
    expect(both.conditions).toEqual([])
  })

  it('produces an empty patch when everything is already at rest', () => {
    const mech = makeMech()
    expect(downtimeMechPatch(mech, undefined, 3, allDowntimeSteps())).toEqual({})
  })

  it('a non-operational Mech Bay blocks restore + repair but not Uses recharge (p.221)', () => {
    const mech = makeMech({
      currentSP: 2,
      currentEP: 1,
      currentHeat: 4,
      systemConditions: { [TL1_SYSTEM]: 'damaged' },
      conditions: [CHASSIS_DAMAGED_CONDITION],
      itemUses: { [TL1_SYSTEM]: 1 }
    })
    const patch = downtimeMechPatch(mech, undefined, 3, allDowntimeSteps(), { operational: false })
    // No SP/EP/Heat restore, no repairs…
    expect(patch.currentSP).toBeUndefined()
    expect(patch.currentEP).toBeUndefined()
    expect(patch.currentHeat).toBeUndefined()
    expect(patch.systemConditions).toBeUndefined()
    expect(patch.conditions).toBeUndefined()
    // …but Uses still recharge (Downtime rest, not the bay).
    expect(patch.itemUses).toEqual({})
  })

  it('an operational Mech Bay passed explicitly behaves like the default', () => {
    const mech = makeMech({ currentSP: 2, currentHeat: 4 })
    const gated = downtimeMechPatch(mech, undefined, 3, allDowntimeSteps(), { operational: true })
    const defaulted = downtimeMechPatch(mech, undefined, 3, allDowntimeSteps())
    expect(gated).toEqual(defaulted)
  })

  it('repairs damaged system/module conditions and clears Chassis Damaged', () => {
    const highTl = findHighTlSystemSlug(5)
    const mech = makeMech({
      systemConditions: { [TL1_SYSTEM]: 'damaged', [highTl]: 'damaged' },
      moduleConditions: { [TL1_MODULE]: 'damaged' },
      conditions: ['Prone', CHASSIS_DAMAGED_CONDITION]
    })
    const patch = downtimeMechPatch(mech, undefined, 3, allDowntimeSteps())
    expect(patch.systemConditions).toEqual({ [TL1_SYSTEM]: 'intact', [highTl]: 'damaged' })
    expect(patch.moduleConditions).toEqual({ [TL1_MODULE]: 'intact' })
    expect(patch.conditions).toEqual(['Prone'])
  })

  it('leaves destroyed item conditions untouched', () => {
    const mech = makeMech({
      systemConditions: { [TL1_SYSTEM]: 'destroyed' }
    })
    const patch = downtimeMechPatch(mech, undefined, 6, allDowntimeSteps())
    expect(patch.systemConditions).toBeUndefined()
  })

  it('recharges itemUses by clearing the map (absent = full)', () => {
    const mech = makeMech({ itemUses: { [TL1_SYSTEM]: 1 } })
    const patch = downtimeMechPatch(mech, undefined, 3, allDowntimeSteps())
    expect(patch.itemUses).toEqual({})
  })

  it('skips a Destroyed mech entirely', () => {
    const mech = makeMech({
      conditions: ['Destroyed'],
      currentSP: 0,
      currentHeat: 9,
      itemUses: { a: 0 }
    })
    expect(downtimeMechPatch(mech, undefined, 6, allDowntimeSteps())).toEqual({})
  })

  it('applies nothing when every step is skipped', () => {
    const mech = makeMech({
      currentSP: 1,
      currentHeat: 5,
      systemConditions: { [TL1_SYSTEM]: 'damaged' },
      itemUses: { [TL1_SYSTEM]: 0 }
    })
    expect(downtimeMechPatch(mech, undefined, 6, noSteps())).toEqual({})
  })

  it('honours individual step toggles (repair off, restore on)', () => {
    const mech = makeMech({
      currentHeat: 5,
      systemConditions: { [TL1_SYSTEM]: 'damaged' }
    })
    const patch = downtimeMechPatch(mech, undefined, 6, {
      ...allDowntimeSteps(),
      repairItems: false
    })
    expect(patch.currentHeat).toBe(0)
    expect(patch.systemConditions).toBeUndefined()
  })
})

// ---------------------------------------------------------------------------
// downtimePilotPatch
// ---------------------------------------------------------------------------

describe('downtimePilotPatch', () => {
  it('heals injuries per the Med Bay bands, then restores HP to the RECOVERED max', () => {
    const pilot = makePilot({
      currentHP: 3,
      injuries: [
        { severity: 'minor', note: 'sprain' },
        { severity: 'major', note: 'break' }
      ]
    })
    // Tech 3-4 bay: minor heals, major stays → maxHP = 10 − 2 = 8.
    const patch = downtimePilotPatch(pilot, medBay({ healsMajor: false }), allDowntimeSteps())
    expect(patch.injuries).toEqual([{ severity: 'major', note: 'break' }])
    expect(patch.currentHP).toBe(8)
  })

  it("restores HP/AP to the crawler tier's Stat Training maxima", () => {
    const pilot = makePilot({ currentHP: 3, currentAP: 1 })
    // Tech 4: 10 + 2×3 = 16 HP, 5 + 1×3 = 8 AP (tier-derived).
    const patch = downtimePilotPatch(pilot, medBay(), allDowntimeSteps(), 4)
    expect(patch.currentHP).toBe(16)
    expect(patch.currentAP).toBe(8)
  })

  it('heals major and minor injuries at Tech 5-6 and restores to full base HP', () => {
    const pilot = makePilot({
      currentHP: 0,
      injuries: [
        { severity: 'minor', note: 'sprain' },
        { severity: 'major', note: 'break' }
      ]
    })
    const patch = downtimePilotPatch(pilot, medBay(), allDowntimeSteps())
    expect(patch.injuries).toEqual([])
    expect(patch.currentHP).toBe(10)
  })

  it('restores AP but NOT HP or injuries when the Med Bay is not operational', () => {
    const pilot = makePilot({
      currentHP: 2,
      currentAP: 1,
      injuries: [{ severity: 'minor', note: 'sprain' }]
    })
    const offline = medBay({
      damaged: true,
      operational: false,
      healsMinor: false,
      healsMajor: false
    })
    const patch = downtimePilotPatch(pilot, offline, allDowntimeSteps())
    expect(patch.currentAP).toBe(5)
    expect(patch.currentHP).toBeUndefined()
    expect(patch.injuries).toBeUndefined()
  })

  it('respects maxHpOverride/maxApOverride in the restored values', () => {
    const pilot = makePilot({ currentHP: 1, currentAP: 0, maxHpOverride: 12, maxApOverride: 6 })
    const patch = downtimePilotPatch(pilot, medBay(), allDowntimeSteps())
    expect(patch.currentHP).toBe(12)
    expect(patch.currentAP).toBe(6)
  })

  it('adds exactly +1 Training Point (absent reads as 0)', () => {
    expect(downtimePilotPatch(makePilot(), medBay(), allDowntimeSteps()).trainingPoints).toBe(1)
    expect(
      downtimePilotPatch(makePilot({ trainingPoints: 3 }), medBay(), allDowntimeSteps())
        .trainingPoints
    ).toBe(4)
  })

  it('recharges equipmentUses but keeps the Orbital Lance Controller count', () => {
    const pilot = makePilot({
      equipmentUses: { 'first-aid-kit': 0, [ORBITAL_LANCE]: 1 }
    })
    const patch = downtimePilotPatch(pilot, medBay(), allDowntimeSteps())
    expect(patch.equipmentUses).toEqual({ [ORBITAL_LANCE]: 1 })
  })

  it('omits equipmentUses when nothing recharges', () => {
    const pilot = makePilot({ equipmentUses: { [ORBITAL_LANCE]: 1 } })
    const patch = downtimePilotPatch(pilot, medBay(), allDowntimeSteps())
    expect(patch.equipmentUses).toBeUndefined()
  })

  it('clears usedAbilities and the once-per-Downtime usedToggles', () => {
    const pilot = makePilot({
      usedAbilities: ['power-slide'],
      usedToggles: { background: true, motto: false }
    })
    const patch = downtimePilotPatch(pilot, medBay(), allDowntimeSteps())
    expect(patch.usedAbilities).toEqual([])
    expect(patch.usedToggles).toEqual({})
  })

  it('produces an empty patch for a rested pilot with training skipped', () => {
    const pilot = makePilot()
    const patch = downtimePilotPatch(pilot, medBay(), {
      ...allDowntimeSteps(),
      trainPilots: false
    })
    expect(patch).toEqual({})
  })

  it('applies nothing when every step is skipped', () => {
    const pilot = makePilot({
      currentHP: 1,
      currentAP: 0,
      injuries: [{ severity: 'minor', note: 'sprain' }],
      usedAbilities: ['x'],
      usedToggles: { keepsake: true },
      equipmentUses: { 'first-aid-kit': 0 }
    })
    expect(downtimePilotPatch(pilot, medBay(), noSteps())).toEqual({})
  })
})
