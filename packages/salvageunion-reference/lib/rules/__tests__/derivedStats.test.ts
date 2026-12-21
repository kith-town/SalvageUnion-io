/**
 * Unit tests for derivedStats.ts — derived maxima for all three entities.
 * The pilot max-HP derivation is rules-critical and pinned:
 *
 *   maxHP = 10 + 2×(crawler tech − 1)
 *           − Σ(minor injury: 1, major injury: 2)
 *
 * Mech maxima use a hand-crafted chassis; crawler max SP uses REAL
 * crawler-tech-levels data from salvageunion-reference.
 */
import { describe, expect, it } from 'bun:test'
import { getEntitySlug, SalvageUnionReference } from '../../index'
import type { ChassisStats } from '../derivedStats'
import {
  crawlerMaxSP,
  crawlerMaxSPParts,
  injuryMaxHpPenalty,
  isPilotDead,
  mechMaxCargo,
  mechMaxCargoParts,
  mechMaxEP,
  mechMaxHeat,
  mechMaxHeatParts,
  mechMaxSP,
  mechMaxSPParts,
  PILOT_BASE_AP,
  PILOT_BASE_HP,
  PILOT_BASE_INVENTORY_SLOTS,
  parseCrawlerTechLevel,
  pilotMaxAP,
  pilotMaxAPParts,
  pilotMaxHP,
  pilotMaxHPParts,
  pilotMaxInventorySlots,
  pilotMaxInventorySlotsParts,
  pinFor
} from '../derivedStats'

// ---------------------------------------------------------------------------
// Pilot
// ---------------------------------------------------------------------------

describe('pilot derivation', () => {
  it('base pilot: maxHP 10, maxAP 5', () => {
    const pilot = {}
    expect(pilotMaxHP(pilot)).toBe(PILOT_BASE_HP)
    expect(pilotMaxAP(pilot)).toBe(PILOT_BASE_AP)
  })

  it('injury penalties: minor −1, major −2, stacking', () => {
    expect(injuryMaxHpPenalty([{ severity: 'minor', note: '' }])).toBe(1)
    expect(injuryMaxHpPenalty([{ severity: 'major', note: '' }])).toBe(2)
    expect(
      injuryMaxHpPenalty([
        { severity: 'minor', note: 'shrapnel' },
        { severity: 'minor', note: 'burns' },
        { severity: 'major', note: 'poison' }
      ])
    ).toBe(4)
    expect(injuryMaxHpPenalty(undefined)).toBe(0)
  })

  it('pinned formula: maxHP = 10 − injuries', () => {
    const pilot = {
      injuries: [
        { severity: 'minor' as const, note: '' },
        { severity: 'major' as const, note: '' }
      ]
    }
    expect(pilotMaxHP(pilot)).toBe(10 - 3)
  })

  it('maxAP = 5', () => {
    expect(pilotMaxAP({})).toBe(5)
  })

  it('dead state: maxHP ≤ 0 — not clamped away', () => {
    const dying = {
      injuries: Array.from({ length: 5 }, () => ({
        severity: 'major' as const,
        note: ''
      }))
    }
    expect(pilotMaxHP(dying)).toBe(0)
    expect(isPilotDead(dying)).toBe(true)
    expect(isPilotDead({})).toBe(false)
  })
})

// Stat Training is ALWAYS derived from the crawler tier —
// +2 HP / +1 AP per tech level above 1 — with no per-pilot training record.
describe('pilot Stat Training follows the crawler tech level', () => {
  it.each([
    [undefined, 10, 5],
    [1, 10, 5],
    [2, 12, 6],
    [3, 14, 7],
    [4, 16, 8],
    [5, 18, 9],
    [6, 20, 10]
  ])('Tech %p → %i HP / %i AP', (crawlerTechLevel, hp, ap) => {
    expect(pilotMaxHP({ crawlerTechLevel })).toBe(hp)
    expect(pilotMaxAP({ crawlerTechLevel })).toBe(ap)
  })

  it('renders as its own named provenance line, not the base', () => {
    const hp = pilotMaxHPParts({ crawlerTechLevel: 3 })
    expect(hp.base).toBe(PILOT_BASE_HP)
    expect(hp.sources).toEqual([
      {
        source: 'Crawler Tech 3',
        ref: 'Pilot Bay',
        stat: 'maxHp',
        amount: 4,
        copies: 1
      }
    ])
    const ap = pilotMaxAPParts({ crawlerTechLevel: 3 })
    expect(ap.sources).toEqual([
      {
        source: 'Crawler Tech 3',
        ref: 'Pilot Bay',
        stat: 'maxAp',
        amount: 2,
        copies: 1
      }
    ])
  })

  it('adds no line at Tech 1', () => {
    expect(pilotMaxHPParts({ crawlerTechLevel: 1 }).sources).toEqual([])
    expect(pilotMaxAPParts({ crawlerTechLevel: 1 }).sources).toEqual([])
  })

  it('clamps an out-of-range level into 1..6', () => {
    expect(pilotMaxHP({ crawlerTechLevel: 9 })).toBe(20)
    expect(pilotMaxHP({ crawlerTechLevel: 0 })).toBe(10)
  })

  it('stacks with injuries', () => {
    const pilot = {
      crawlerTechLevel: 3,
      injuries: [{ severity: 'major' as const, note: '' }]
    }
    expect(pilotMaxHP(pilot)).toBe(10 + 4 - 2)
    expect(pilotMaxAP(pilot)).toBe(5 + 2)
  })

  it('an absolute pin still wins, and keeps the tier-derived value as `derived`', () => {
    const hp = pilotMaxHPParts({ crawlerTechLevel: 6, maxHpOverride: 11 })
    expect(hp.total).toBe(11)
    expect(hp.derived).toBe(20)
    expect(pilotMaxAP({ crawlerTechLevel: 6, maxApOverride: 4 })).toBe(4)
  })

  it('keeps the unfloored dead state: the tier bonus offsets injuries', () => {
    const injuries = Array.from({ length: 6 }, () => ({ severity: 'major' as const, note: '' }))
    // Tech 1: 10 − 12 = −2 → dead, and the negative total is not floored away.
    expect(pilotMaxHP({ injuries })).toBe(-2)
    expect(isPilotDead({ injuries })).toBe(true)
    // Tech 3: 14 − 12 = 2 → alive.
    expect(pilotMaxHP({ injuries, crawlerTechLevel: 3 })).toBe(2)
    expect(isPilotDead({ injuries, crawlerTechLevel: 3 })).toBe(false)
  })
})

// ---------------------------------------------------------------------------
// Mech
// ---------------------------------------------------------------------------

const chassis: ChassisStats = {
  structurePoints: 10,
  energyPoints: 6,
  heatCapacity: 5,
  cargoCapacity: 6
}

describe('mech derivation', () => {
  const bare = { chassisRef: 'no-such-chassis' }

  it('is the chassis stat with nothing installed', () => {
    expect(mechMaxSP(bare, chassis)).toBe(10)
    expect(mechMaxEP(bare, chassis)).toBe(6)
    expect(mechMaxHeat(bare, chassis)).toBe(5)
    expect(mechMaxCargo(bare, chassis)).toBe(6)
  })

  it('resolves the chassis by SLUG from the reference ORM when not injected', () => {
    const real = SalvageUnionReference.Chassis.all()[0]
    expect(real).toBeDefined()
    if (!real) return
    const mech = { chassisRef: getEntitySlug(real) }
    expect(mechMaxSP(mech)).toBe(real.structurePoints ?? 0)
  })
})

// ---------------------------------------------------------------------------
// Installed system/module contributions (data-driven, real ORM items).
//
// Reference data (packages/salvageunion-reference/data/systems.json) — each of
// these declares ONE `contributions` entry, `target: 'self'`:
//   Cargo Pod        -> cargoCapacity   +1  (Core Book p.164)
//   Transport Hold   -> cargoCapacity   +4  (Core Book p.168)
//   Heat Sink        -> heatCapacity    +1  (Core Book p.170)
//   Capacitance Bank -> energyPoints    +2  (Core Book p.173)
//   Composite Armour -> structurePoints +5  (Core Book p.173)
// ---------------------------------------------------------------------------
describe('cap overrides — absolute pins (ADR-022 amendment)', () => {
  const bare = { chassisRef: 'no-such-chassis' }

  it('a pin replaces the derived total and retains the baseline', () => {
    const parts = mechMaxSPParts({ ...bare, systems: ['heat-sink'], maxSpOverride: 40 }, chassis)
    expect(parts.total).toBe(40)
    expect(parts.overridden).toBe(true)
    expect(parts.override).toBe(40)
    // The derivation keeps running underneath so revert has a target.
    expect(parts.derived).toBe(10)
    expect(parts.base).toBe(10)
  })

  it('without a pin the derivation stands', () => {
    const parts = mechMaxSPParts(bare, chassis)
    expect(parts.total).toBe(10)
    expect(parts.overridden).toBe(false)
    expect(parts.override).toBeUndefined()
  })

  it('a pin of 0 is honoured, not treated as absent', () => {
    const parts = mechMaxSPParts({ ...bare, maxSpOverride: 0 }, chassis)
    expect(parts.overridden).toBe(true)
    expect(parts.total).toBe(0)
  })

  it('pilot max HP stays unclamped so the dead state survives a lethal injury total', () => {
    const parts = pilotMaxHPParts({
      injuries: [
        { severity: 'major' as const, note: '' },
        { severity: 'major' as const, note: '' },
        { severity: 'major' as const, note: '' },
        { severity: 'major' as const, note: '' },
        { severity: 'major' as const, note: '' },
        { severity: 'major' as const, note: '' }
      ]
    })
    expect(parts.total).toBeLessThanOrEqual(0)
    expect(
      isPilotDead({
        injuries: [
          { severity: 'major' as const, note: '' },
          { severity: 'major' as const, note: '' },
          { severity: 'major' as const, note: '' },
          { severity: 'major' as const, note: '' },
          { severity: 'major' as const, note: '' },
          { severity: 'major' as const, note: '' }
        ]
      })
    ).toBe(true)
  })

  it('a pin equal to the derivation adds +0, so it is not an override', () => {
    // Upgrades caught up with a pin: Tech 3 Stat Training derives 14, pinned 14.
    const hp = pilotMaxHPParts({ crawlerTechLevel: 3, maxHpOverride: 14 })
    expect(hp.overridden).toBe(false)
    expect(hp.override).toBeUndefined()
    expect(hp.total).toBe(14)
    expect(hp.derived).toBe(14)

    const sp = mechMaxSPParts({ ...bare, maxSpOverride: 10 }, chassis)
    expect(sp.overridden).toBe(false)
    expect(sp.total).toBe(10)
  })

  it('the same pin flags again once the derivation moves past it', () => {
    // Still stored, still the player's absolute pin: at Tech 4 it is −2.
    const hp = pilotMaxHPParts({ crawlerTechLevel: 4, maxHpOverride: 14 })
    expect(hp.overridden).toBe(true)
    expect(hp.total).toBe(14)
    expect(hp.derived).toBe(16)
  })

  it('compares as displayed: a 0 pin on a dead pilot adds nothing', () => {
    const injuries = Array.from({ length: 6 }, () => ({ severity: 'major' as const, note: '' }))
    const hp = pilotMaxHPParts({ injuries, maxHpOverride: 0 })
    expect(hp.overridden).toBe(false)
    expect(isPilotDead({ injuries, maxHpOverride: 0 })).toBe(true)
  })

  it('pinFor never writes a pin equal to the derivation', () => {
    const hp = pilotMaxHPParts({ crawlerTechLevel: 3 })
    expect(pinFor(14, hp)).toBeUndefined()
    expect(pinFor(15, hp)).toBe(15)
    expect(pinFor(0, hp)).toBe(0)
    // A dead pilot derives below 0 and displays 0: pinning 0 is no change.
    const dead = pilotMaxHPParts({
      injuries: Array.from({ length: 6 }, () => ({ severity: 'major' as const, note: '' }))
    })
    expect(pinFor(0, dead)).toBeUndefined()
  })

  it('a pilot HP pin overrides the injury penalty', () => {
    const parts = pilotMaxHPParts({
      injuries: [{ severity: 'major' as const, note: '' }],
      maxHpOverride: 12
    })
    expect(parts.total).toBe(12)
    expect(parts.derived).toBe(8)
  })
})

describe('pilot inventory capacity', () => {
  // Pins the equivalence with the derivation this replaced (The app's
  // pilotInventoryCapacity): base 6 + ability
  // contributions, floored at 0 — plus the override path that field never had.
  it('is the rules base with no modifiers', () => {
    expect(pilotMaxInventorySlots({})).toBe(PILOT_BASE_INVENTORY_SLOTS)
    expect(PILOT_BASE_INVENTORY_SLOTS).toBe(6)
  })

  it("applies Beefcake's +4 inventorySlots as a NAMED source, not an anonymous total", () => {
    const parts = pilotMaxInventorySlotsParts({ abilities: ['beefcake'] })
    expect(parts.total).toBe(10)
    expect(parts.base).toBe(6)
    expect(parts.sources.map(s => [s.source, s.amount])).toEqual([['Beefcake', 4]])
  })

  it('honours maxInventorySlotsOverride as an absolute pin, retaining the derived value', () => {
    const parts = pilotMaxInventorySlotsParts({
      abilities: ['beefcake'],
      maxInventorySlotsOverride: 3
    })
    expect(parts.overridden).toBe(true)
    expect(parts.total).toBe(3)
    expect(parts.derived).toBe(10)
  })

  it('a pin of 0 is honoured, not treated as absent', () => {
    const parts = pilotMaxInventorySlotsParts({ maxInventorySlotsOverride: 0 })
    expect(parts.overridden).toBe(true)
    expect(parts.total).toBe(0)
  })
})

describe('installed system/module contributions', () => {
  const bare = { chassisRef: 'no-such-chassis' }
  // Installed systems' `contributions` land in named `sources`, never the
  // ANONYMOUS `installed` slot; the numbers below pin the arithmetic.
  const sourceOf = (parts: { sources: { source: string; amount: number }[] }) =>
    parts.sources.map(s => [s.source, s.amount])

  it('sums a single installed item contribution into the relevant maximum', () => {
    const mech = { ...bare, systems: ['cargo-pod'] }
    // base cargoCapacity 6 + Cargo Pod +1 = 7
    expect(mechMaxCargo(mech, chassis)).toBe(7)
    const parts = mechMaxCargoParts(mech, chassis)
    expect(parts.installed).toBe(0)
    expect(sourceOf(parts)).toEqual([['Cargo Pod', 1]])
  })

  it('stacks contributions across multiple installed copies (2x Heat Sink = +2)', () => {
    const mech = { ...bare, systems: ['heat-sink', 'heat-sink'] }
    // base heatCapacity 5 + 2 Heat Sinks (+1 each) = 7
    expect(mechMaxHeat(mech, chassis)).toBe(7)
    const parts = mechMaxHeatParts(mech, chassis)
    expect(sourceOf(parts)).toEqual([['Heat Sink', 2]])
    expect(parts.sources[0]?.copies).toBe(2)
  })

  it('applies Composite Armour +5 Max SP, per installed copy', () => {
    // Its rules text -- "increases your Mech's Max SP by 5 for each Composite
    // Armour System you have installed" -- is a flat per-copy contribution.
    const one = { ...bare, systems: ['composite-armour'] }
    expect(mechMaxSP(one, chassis)).toBe(15) // base 10 + 5
    expect(sourceOf(mechMaxSPParts(one, chassis))).toEqual([['Composite Armour', 5]])

    const two = { ...bare, systems: ['composite-armour', 'composite-armour'] }
    expect(mechMaxSP(two, chassis)).toBe(20) // base 10 + 5 + 5
    expect(sourceOf(mechMaxSPParts(two, chassis))).toEqual([['Composite Armour', 10]])
  })

  it('adds installed contributions on top of the chassis stat', () => {
    const mech = { ...bare, systems: ['capacitance-bank', 'capacitance-bank'] }
    // base energyPoints 6 + 2 banks (+2 each = +4) = 10
    expect(mechMaxEP(mech, chassis)).toBe(10)
  })

  it('mixes system and module refs and ignores unresolved / no-contribution items', () => {
    const mech = {
      ...bare,
      systems: ['cargo-pod', 'transport-hold', 'made-up-system'],
      modules: []
    }
    // base 6 + Cargo Pod 1 + Transport Hold 4 = 11; unknown item contributes 0
    expect(mechMaxCargo(mech, chassis)).toBe(11)
  })

  it('contributes 0 when no installed lists are provided', () => {
    const parts = mechMaxCargoParts(bare, chassis)
    expect(parts.sources).toEqual([])
    expect(parts.installed).toBe(0)
    expect(mechMaxCargo(bare, chassis)).toBe(6)
  })
})

// ---------------------------------------------------------------------------
// Crawler
// ---------------------------------------------------------------------------

describe('crawler derivation', () => {
  it('max SP comes from the tech level ORM record (no slug regex fallback to 0-pips)', () => {
    const tl3 = SalvageUnionReference.CrawlerTechLevels.find(t => t.techLevel === 3)
    expect(tl3).toBeDefined()
    expect(crawlerMaxSP({ techLevel: 3 })).toBe(tl3?.structurePoints ?? -1)
  })

  it('the Battle type’s +5 applies AT READ from its stored max_sp_bonus mutation', () => {
    const battle = SalvageUnionReference.Crawlers.getByName('Battle')
    expect(battle).toBeDefined()
    const base = crawlerMaxSP({ techLevel: 1 })
    expect(crawlerMaxSP({ techLevel: 1, type: 'battle' })).toBe(base + 5)
    // A type swap re-derives in BOTH directions — no stored residue.
    expect(crawlerMaxSP({ techLevel: 1, type: 'engineering' })).toBe(base)
  })

  it('type bonus is decomposed by crawlerMaxSPParts', () => {
    const parts = crawlerMaxSPParts({ techLevel: 1, type: 'battle' })
    expect(parts.base).toBe(20)
    expect(parts.typeBonus).toBe(5)
    expect(parts.total).toBe(25)
  })

  it('an unresolvable type ref contributes no bonus', () => {
    const base = crawlerMaxSP({ techLevel: 1 })
    expect(crawlerMaxSP({ techLevel: 1, type: 'no-such-type' })).toBe(base)
  })

  it('no Tech Level derives 0', () => {
    expect(crawlerMaxSP({ techLevel: undefined })).toBe(0)
  })
})

describe('parseCrawlerTechLevel', () => {
  it('parses a "tech-N" slug to its numeric level', () => {
    expect(parseCrawlerTechLevel('tech-3')).toBe(3)
    expect(parseCrawlerTechLevel('tech-6')).toBe(6)
  })

  it('returns undefined for a slug with no digits', () => {
    expect(parseCrawlerTechLevel('tech')).toBeUndefined()
    expect(parseCrawlerTechLevel('')).toBeUndefined()
  })

  it('takes a stored number as it is, and nothing else', () => {
    expect(parseCrawlerTechLevel(4)).toBe(4)
    expect(parseCrawlerTechLevel(2.5)).toBeUndefined()
    expect(parseCrawlerTechLevel(null)).toBeUndefined()
  })
})
