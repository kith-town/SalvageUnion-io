/**
 * Tests for playActions — Play's pure patch builders. Each function is
 * driven with an injected deterministic `Roll` and asserted on the exact
 * `Partial<Mech>` / `Partial<Pilot>` it produces, so the button/action
 * handlers can't drift from the rules engine (ADR-006/ADR-007).
 *
 * buildMechActions touches the reference ORM, so preload('all') runs once.
 */

import { describe, expect, test } from 'bun:test'
import { getEntitySlug, SalvageUnionReference, toEntityModel } from 'salvageunion-reference'
import type { Roll } from 'salvageunion-reference/rules'
import { mechFixture, pilotFixture } from '../../../components/__tests__/fixtures'
import type { PlayAction } from '../actionList'
import {
  buildMechActions,
  buildPilotActions,
  isAreaSalvage,
  isReadOnlyAction,
  ownRollTable
} from '../actionList'
import {
  actionInRange,
  actionReachable,
  activationHeatGate,
  activationPatch,
  coreMechanicRowText,
  economyForActivation,
  economyUnderScene,
  hasCurrencyChoice,
  hasVariableHot,
  heatCheckOncePatch,
  isDestructiveOutcome,
  mechPush,
  pilotActivationPatch,
  pilotOverloadPatch,
  pushPatch,
  shutdownTogglePatch,
  ventPatch
} from '../actionPatches'
import { actionEconomy } from '../mechItems'

/** A deterministic roller that returns the queued values, then 20. */
function seqRoll(values: number[]): Roll {
  let i = 0
  return () => values[i++] ?? 20
}

/** Heat for one activation at a picked X. */
const heatAt = (action: Parameters<typeof actionEconomy>[0], x: number) =>
  actionEconomy(action, x).heat

describe('reactor patches', () => {
  test('pushPatch: passed Heat Check adds +2 Heat, no shutdown', () => {
    // Heat Check d20 = 20 → always a success (no overload).
    const { patch, nextHeat } = pushPatch({
      heat: 3,
      heatCap: 10,
      currentSP: 8,
      conditions: [],
      roll: seqRoll([20])
    })
    expect(nextHeat).toBe(5)
    expect(patch.currentHeat).toBe(5)
    expect(patch.conditions).toBeUndefined()
  })

  test('pushPatch: overheat overload applies shutdown + Vulnerable + SP damage', () => {
    // Push to Heat 20 (cap), Heat Check d20 = 1 (overload), overload roll = 15 (overheat).
    const { patch, nextHeat } = pushPatch({
      heat: 18,
      heatCap: 20,
      currentSP: 10,
      conditions: ['Prone', 'vulnerable'],
      roll: seqRoll([1, 15])
    })
    expect(nextHeat).toBe(20)
    expect(patch.currentHeat).toBe(20)
    // Added to what the mech already carries, never twice.
    expect(patch.conditions).toEqual(['Prone', 'vulnerable', 'Shutdown'])
    expect(patch.currentSP).toBe(0) // 10 − 20, clamped
  })

  test('pushPatch: Meltdown (overload roll 1) is player-confirmed, NOT auto-destroyed', () => {
    // Heat Check d20 = 1 (overload), overload roll = 1 (meltdown).
    const { patch, meltdown } = pushPatch({
      heat: 18,
      heatCap: 20,
      currentSP: 10,
      conditions: [],
      roll: seqRoll([1, 1])
    })
    expect(meltdown).toBe(true)
    // Destroyed must NOT auto-apply — Play gates it (ADR-007).
    expect(patch.conditions ?? []).not.toContain('Destroyed')
  })

  test('heatCheckOncePatch: no +2, persists current Heat; meltdown gated', () => {
    const passed = heatCheckOncePatch({
      heat: 6,
      currentSP: 5,
      conditions: [],
      roll: seqRoll([20])
    })
    expect(passed.patch.currentHeat).toBe(6)
    expect(passed.patch.conditions).toBeUndefined()
    expect(passed.meltdown).toBe(false)
    const melt = heatCheckOncePatch({
      heat: 20,
      currentSP: 5,
      conditions: [],
      roll: seqRoll([1, 1])
    })
    expect(melt.meltdown).toBe(true)
    expect(melt.patch.conditions ?? []).not.toContain('Destroyed')
  })

  test('ventPatch dumps Heat to 0 + Vulnerable, no auto-shutdown (Vent ≠ Shutdown, play.md §14.1)', () => {
    expect(ventPatch(['Prone'])).toEqual({ currentHeat: 0, conditions: ['Prone', 'Vulnerable'] })
  })

  test('shutdownTogglePatch flips Shutdown and the Vulnerable that comes with it (p.235)', () => {
    expect(shutdownTogglePatch([])).toEqual({ conditions: ['Shutdown', 'Vulnerable'] })
    expect(shutdownTogglePatch(['Prone', 'shutdown', 'Vulnerable'])).toEqual({
      conditions: ['Prone']
    })
  })
})

describe('under a Scene’s conditions (Workshop Manual p.306, False Flag p.9)', () => {
  // A Mule's Heat Capacity is 6.
  const mule = (currentHeat: number) =>
    mechFixture({ id: 'm-scene', name: 'Rig', chassisRef: 'mule', currentHeat })

  test('a Push in a Radiation Storm adds 4 Heat, and says so', () => {
    const pushed = mechPush(mule(1), undefined, seqRoll([20]), 2)
    expect(pushed?.patch.currentHeat).toBe(5)
    expect(pushed?.text.startsWith('+4 Heat → 5.')).toBe(true)
  })

  test('Freezing halves it: a Push adds 1', () => {
    expect(mechPush(mule(3), undefined, seqRoll([20]), 0.5)?.patch.currentHeat).toBe(4)
  })

  test('no Push where the scaled Heat would pass the Heat Cap', () => {
    const hot = mule(4)
    expect(mechPush(hot, undefined, seqRoll([20]))).not.toBeNull()
    expect(mechPush(hot, undefined, seqRoll([20]), 2)).toBeNull()
  })

  test('Hot Heat scales, rounded down; EP and uses do not', () => {
    const base = { epCost: 2, heat: 3, maxUses: 1 }
    expect(economyUnderScene(base, 2)).toEqual({ epCost: 2, heat: 6, maxUses: 1 })
    expect(economyUnderScene(base, 0.5)).toEqual({ epCost: 2, heat: 1, maxUses: 1 })
    expect(economyUnderScene(base, 1)).toBe(base)
  })
})

describe('activationPatch', () => {
  test('spends EP + Hot Heat and ticks Uses down', () => {
    const patch = activationPatch({
      itemKey: 'flak-cannon',
      economy: { epCost: 2, heat: 1, maxUses: 3 },
      currentEP: 5,
      currentHeat: 4,
      heatCap: 10,
      prevUses: undefined
    })
    expect(patch.currentEP).toBe(3)
    expect(patch.currentHeat).toBe(5)
    expect(patch.itemUses).toEqual({ 'flak-cannon': 2 })
  })

  test('clamps Heat to the cap and EP at 0', () => {
    const patch = activationPatch({
      itemKey: 'x',
      economy: { epCost: 9, heat: 5, maxUses: 0 },
      currentEP: 2,
      currentHeat: 8,
      heatCap: 10,
      prevUses: undefined
    })
    expect(patch.currentEP).toBe(0)
    expect(patch.currentHeat).toBe(10)
    expect(patch.itemUses).toBeUndefined()
  })
})

describe('buildMechActions', () => {
  test('surfaces a chassis ability action, stamped CHS', () => {
    // Find a chassis whose resolveActions returns at least one action.
    const chassis = SalvageUnionReference.Chassis.all().find(c => {
      const acts = SalvageUnionReference.resolveActions(c)
      return acts !== undefined && acts.length > 0
    })
    expect(chassis).toBeTruthy()

    const mech = mechFixture({
      id: 'm1',
      name: 'Rig',
      chassisRef: chassis ? getEntitySlug(chassis) : ''
    })
    const deck = buildMechActions(mech)
    expect(deck.length).toBeGreaterThan(0)
    expect(deck.every(pa => pa.stamp === 'CHS')).toBe(true)
    expect(deck.every(pa => pa.currency === 'EP')).toBe(true)
  })

  test('lists EVERY action of a multi-action installed system', () => {
    // A system with more than one resolvable action → more than one deck card.
    const multi = SalvageUnionReference.Systems.all().find(sys => {
      const acts = SalvageUnionReference.resolveActions(sys)
      return acts !== undefined && acts.filter(a => !a.hidden).length > 1
    })

    if (!multi) return // dataset has none — nothing to assert
    const mech = mechFixture({
      id: 'm3',
      name: 'Rig',
      chassisRef: 'not-a-real-chassis',
      systems: [getEntitySlug(multi)]
    })
    const deck = buildMechActions(mech)
    expect(deck.length).toBeGreaterThan(1)
    expect(deck.every(pa => pa.stamp === 'SYS')).toBe(true)
    // Every card shares the same owner (the system) but has a distinct key.
    expect(new Set(deck.map(pa => pa.ownerName)).size).toBe(1)
    expect(new Set(deck.map(pa => pa.key)).size).toBe(deck.length)
  })

  test('empty for an unresolvable chassis with no items', () => {
    const mech = mechFixture({ id: 'm2', name: 'Ghost', chassisRef: 'not-a-real-chassis' })
    expect(buildMechActions(mech)).toEqual([])
  })
})

describe('buildPilotActions', () => {
  test('surfaces ability + equipment actions on the AP economy', () => {
    const ability = SalvageUnionReference.Abilities.all().find(a => {
      const acts = SalvageUnionReference.resolveActions(a)
      return acts !== undefined && acts.filter(x => !x.hidden).length > 0
    })
    expect(ability).toBeTruthy()

    const pilot = pilotFixture({
      id: 'p1',
      name: 'Vex',
      abilities: [ability ? getEntitySlug(ability) : '']
    })
    const deck = buildPilotActions(pilot)
    expect(deck.length).toBeGreaterThan(0)
    expect(deck.every(pa => pa.stamp === 'ABL')).toBe(true)
    expect(deck.every(pa => pa.currency === 'AP')).toBe(true)
  })

  test("carried equipment's actions join the deck as EQP on AP, with the item's condition", () => {
    const kit = SalvageUnionReference.Equipment.getByName('First Aid Kit')
    const gun = SalvageUnionReference.Equipment.getByName('Handheld Riveting Gun')
    if (!kit || !gun) throw new Error('reference equipment missing')
    const kitSlug = getEntitySlug(kit)
    const gunSlug = getEntitySlug(gun)
    const pilot = pilotFixture({
      id: 'p3',
      name: 'Medic',
      equipment: [kitSlug, 'not-an-item', gunSlug],
      equipmentConditions: { [gunSlug]: 'damaged' }
    })
    const deck = buildPilotActions(pilot).filter(pa => pa.kind === 'equipment')
    // The unknown slug is skipped, not a crash.
    expect(deck.every(pa => pa.stamp === 'EQP')).toBe(true)
    expect(deck.every(pa => pa.currency === 'AP')).toBe(true)
    const kitActions = deck.filter(pa => pa.slug === kitSlug)
    const gunActions = deck.filter(pa => pa.slug === gunSlug)
    expect(kitActions.length).toBeGreaterThan(0)
    expect(gunActions.length).toBeGreaterThan(0)
    expect(kitActions.every(pa => pa.ownerName === 'First Aid Kit')).toBe(true)
    expect(kitActions.every(pa => pa.condition === 'intact')).toBe(true)
    expect(gunActions.every(pa => pa.condition === 'damaged')).toBe(true)
    // The repairs it shares with the mech's Riveting Gun cost a pilot AP (p.80).
    const repair = gunActions.find(pa => pa.name === 'System Repair')
    expect(repair ? toEntityModel(repair.action).cost : null).toBe('2 AP')
    expect(deck.every(pa => pa.key.startsWith('equipment:'))).toBe(true)
  })

  test('a pilot with no abilities or equipment still has what every pilot has (p.248)', () => {
    const pilot = pilotFixture({ id: 'p2', name: 'Ghost' })
    const deck = buildPilotActions(pilot)
    expect(deck.map(pa => pa.name)).toEqual([
      'Area Salvage',
      'Mech Salvage',
      'Scrap',
      'Repair',
      'Patch Up',
      'Load'
    ])
    expect(deck[0] && isAreaSalvage(deck[0].action)).toBe(true)
    // Area Salvage sits with the pilot's own; the rest are the everyday group's.
    expect(deck[0]?.everyday).toBeUndefined()
    // Only Mech Salvage of them rolls.
    expect(deck.filter(pa => pa.everyday && !isReadOnlyAction(pa)).map(pa => pa.name)).toEqual([
      'Mech Salvage'
    ])
  })

  test('aboard, they read as the mech does them: a Short Area Salvage at 1 EP (p.248)', () => {
    const pilot = pilotFixture({ id: 'p2', name: 'Ghost' })
    const reads = (deck: PlayAction[]) =>
      deck[0] && [deck[0].action.actionType, toEntityModel(deck[0].action).cost]
    expect(reads(buildPilotActions(pilot))).toEqual(['Long', '1 AP'])
    expect(reads(buildPilotActions(pilot, { aboard: true }))).toEqual(['Short', '1 EP'])
  })

  test('a header that only describes its item is no action (the Riveting Gun, p.168)', () => {
    const mech = mechFixture({ id: 'm3', name: 'Rig', systems: ['riveting-gun'] })
    const names = buildMechActions(mech)
      .filter(pa => pa.kind === 'system')
      .map(pa => pa.name)
    expect(names).toHaveLength(3)
    expect(names).not.toContain('Riveting Gun')
  })

  test('an action rolls its own table where that table answers every die', () => {
    const own = (name: string) => {
      const action = SalvageUnionReference.Actions.getByName(name)
      if (!action) throw new Error(`no action ${name}`)
      return ownRollTable(action)
    }
    expect(own('Escape Hatch')).toBe('Escape Hatch')
    expect(own('Mechapult')).toBe('Mechapult')
    // A Bio-Talon's table is its 20 alone: it attacks on the Core Mechanic.
    expect(own('Bio-Talon')).toBeNull()
    expect(own('Red Laser')).toBeNull()
    // Rolled once the target is hit, or read by another action's roll: not this one's.
    expect(own('Morph Scythes')).toBeNull()
    expect(own('Prawn Sifter')).toBeNull()
  })

  test('a granted item is dealt once, as the item, carrying its picks', () => {
    // Custom Sniper Rifle: the ability grants the item and both state the same
    // action; the line is the item's, so its Modifications reach Play.
    const sniper = SalvageUnionReference.Equipment.getByName('Custom Sniper Rifle')
    if (!sniper) throw new Error('reference equipment missing')
    const slug = getEntitySlug(sniper)
    const picks = { '8688eb63-550c-4d06-9b50-e1649c442da6': ['Rangefinder'] }
    const pilot = pilotFixture({
      id: 'p5',
      name: 'Cali',
      abilities: ['custom-sniper-rifle'],
      equipment: [slug],
      equipmentChoices: { [slug]: picks }
    })
    const lines = buildPilotActions(pilot).filter(pa => pa.name === 'Custom Sniper Rifle')
    expect(lines).toHaveLength(1)
    expect(lines[0]?.kind).toBe('equipment')
    expect(lines[0]?.choices?.selections).toEqual(picks)
    expect(lines[0]?.choices?.from).toBe(sniper.choices)
  })

  test('an item the ability grants is dealt as carried, with its picks, though the record lacks it', () => {
    const picks = { '8688eb63-550c-4d06-9b50-e1649c442da6': ['Silencer'] }
    const pilot = pilotFixture({
      id: 'p6',
      name: 'Caligula',
      abilities: ['custom-sniper-rifle'],
      equipment: [],
      equipmentChoices: { 'custom-sniper-rifle': picks }
    })
    const lines = buildPilotActions(pilot).filter(pa => pa.name === 'Custom Sniper Rifle')
    expect(lines).toHaveLength(1)
    expect(lines[0]?.kind).toBe('equipment')
    expect(lines[0]?.choices?.selections).toEqual(picks)
  })

  test('a stored Area Salvage is dealt once, not twice', () => {
    const pilot = pilotFixture({ id: 'p4', name: 'Rook', abilities: ['area-salvage'] })
    expect(buildPilotActions(pilot).filter(pa => pa.name === 'Area Salvage')).toHaveLength(1)
  })
})

describe('range', () => {
  function mkAction(over: Partial<PlayAction['action']>): PlayAction {
    return {
      key: `k:${over.name ?? over.id ?? Math.random()}`,
      name: (over.name as string) ?? 'A',
      kind: 'system',
      stamp: 'SYS',
      currency: 'EP',
      ownerName: 'Owner',
      slug: 'slug',
      economy: { epCost: 0, heat: 0, maxUses: 0 },
      action: { id: 'a', name: 'A', ...over } as PlayAction['action'],
      condition: 'intact'
    }
  }

  test('actionInRange: no declared range = always in range; else any band inside it', () => {
    const utility = mkAction({})
    const close = mkAction({ range: ['Close'] })
    expect(actionInRange(utility.action, 'Far')).toBe(true)
    expect(actionInRange(close.action, 'Close')).toBe(true)
    expect(actionInRange(close.action, 'Far')).toBe(false)
  })

  test('actionInRange: a range band reaches every nearer band (Core Book p.237)', () => {
    const medium = mkAction({ range: ['Medium'] })
    expect(actionInRange(medium.action, 'Close')).toBe(true)
    expect(actionInRange(medium.action, 'Medium')).toBe(true)
    expect(actionInRange(medium.action, 'Long')).toBe(false)
    const far = mkAction({ range: ['Far'] })
    for (const band of ['Close', 'Medium', 'Long', 'Far'] as const)
      expect(actionInRange(far.action, band)).toBe(true)
    // Two bands listed: the farther one is the reach.
    const two = mkAction({ range: ['Close', 'Long'] })
    expect(actionInRange(two.action, 'Medium')).toBe(true)
    expect(actionInRange(two.action, 'Far')).toBe(false)
  })

  test('actionReachable: destroyed, out-of-range, and heat-locked all fail', () => {
    const ok = mkAction({ range: ['Close'] })
    expect(actionReachable(ok, 'Close', 0, 10)).toBe(true)
    expect(actionReachable(ok, 'Far', 0, 10)).toBe(false)

    const destroyed = { ...ok, condition: 'destroyed' as const }
    expect(actionReachable(destroyed, 'Close', 0, 10)).toBe(false)

    const hot = mkAction({ range: ['Close'], traits: [{ type: 'Hot', amount: 5 }] })
    hot.economy = { epCost: 0, heat: 5, maxUses: 0 }
    expect(actionReachable(hot, 'Close', 8, 10)).toBe(false) // 8 + 5 > 10
    expect(actionReachable(hot, 'Close', 3, 10)).toBe(true) // 3 + 5 <= 10
  })
})

describe('pilotActivationPatch', () => {
  test('spends AP, clamped at 0; no-op for zero cost', () => {
    expect(pilotActivationPatch({ apCost: 2, currentAP: 5 })).toEqual({ currentAP: 3 })
    expect(pilotActivationPatch({ apCost: 9, currentAP: 4 })).toEqual({ currentAP: 0 })
    expect(pilotActivationPatch({ apCost: 0, currentAP: 4 })).toEqual({})
  })
})

describe('resolve flow helpers', () => {
  type Act = PlayAction['action']
  const act = (over: Partial<Act>): Act => ({ id: 'a', name: 'A', ...over }) as Act

  test('hasCurrencyChoice: only for EP-or-AP actions', () => {
    expect(hasCurrencyChoice(act({ activationCurrency: 'EP or AP' }))).toBe(true)
    expect(hasCurrencyChoice(act({ activationCurrency: 'SP or HP' }))).toBe(false)
    expect(hasCurrencyChoice(act({}))).toBe(false)
  })

  test('hasVariableHot: only when a Hot trait carries amount "X"', () => {
    expect(hasVariableHot(act({ traits: [{ type: 'Hot', amount: 'X' }] }))).toBe(true)
    expect(hasVariableHot(act({ traits: [{ type: 'Hot', amount: 2 }] }))).toBe(false)
    expect(hasVariableHot(act({ traits: [{ type: 'Uses', amount: 'X' }] }))).toBe(false)
    expect(hasVariableHot(act({}))).toBe(false)
  })

  test('hotHeatFor: variable Hot uses the picked X; fixed Hot keeps its printed value', () => {
    expect(heatAt(act({ traits: [{ type: 'Hot', amount: 'X' }] }), 4)).toBe(4)
    expect(heatAt(act({ traits: [{ type: 'Hot', amount: 3 }] }), 4)).toBe(3)
    // A fixed Hot with no numeric amount still costs at least 1 (matches actionEconomy).
    expect(heatAt(act({ traits: [{ type: 'Hot' }] }), 4)).toBe(1)
    // Mixed fixed + variable sum together.
    expect(
      heatAt(
        act({
          traits: [
            { type: 'Hot', amount: 2 },
            { type: 'Hot', amount: 'X' }
          ]
        }),
        5
      )
    ).toBe(7)
    expect(heatAt(act({}), 4)).toBe(0)
  })

  test('economyForActivation: overrides Heat only for variable Hot, else passes through', () => {
    const base = { epCost: 2, heat: 1, maxUses: 0 }
    const variable = act({ traits: [{ type: 'Hot', amount: 'X' }] })
    expect(economyForActivation(base, variable, 3)).toEqual({ epCost: 2, heat: 3, maxUses: 0 })
    const fixed = act({ traits: [{ type: 'Hot', amount: 2 }] })
    expect(economyForActivation(base, fixed, 3)).toBe(base)
  })

  test('isDestructiveOutcome: only Cascade Failure is destructive', () => {
    expect(isDestructiveOutcome('cascade')).toBe(true)
    expect(isDestructiveOutcome('failure')).toBe(false)
    expect(isDestructiveOutcome('tough')).toBe(false)
    expect(isDestructiveOutcome('success')).toBe(false)
    expect(isDestructiveOutcome('nailed')).toBe(false)
  })

  test('coreMechanicRowText: the rolled row, verbatim from the SRD table', () => {
    expect(coreMechanicRowText(14)).toBe(
      'You have achieved your goal without any compromises. When attacking, you hit the target and deal standard damage.'
    )
    expect(coreMechanicRowText(8)).toStartWith('You succeed in your action, but at a cost.')
    expect(coreMechanicRowText(1)).toStartWith('Something has gone terribly wrong.')
    expect(coreMechanicRowText(20)).toStartWith('You have overcome the odds')
  })
})

describe('activationHeatGate', () => {
  const ctx = { currentHeat: 8, heatCap: 10 }

  test('an EP activation from the cockpit makes Heat, and is refused past the Heat Cap', () => {
    expect(activationHeatGate({ currency: 'EP', onFoot: false, heat: 2, ...ctx })).toEqual({
      applies: true,
      ok: true
    })
    expect(activationHeatGate({ currency: 'EP', onFoot: false, heat: 3, ...ctx })).toEqual({
      applies: true,
      ok: false
    })
  })

  test('AP and on-foot activations make no Heat, so they always fit', () => {
    expect(activationHeatGate({ currency: 'AP', onFoot: false, heat: 5, ...ctx })).toEqual({
      applies: false,
      ok: true
    })
    expect(activationHeatGate({ currency: 'EP', onFoot: true, heat: 5, ...ctx })).toEqual({
      applies: false,
      ok: true
    })
  })

  test('an activation that adds no Heat fits even at an over-cap reading', () => {
    expect(
      activationHeatGate({ currency: 'EP', onFoot: false, heat: 0, currentHeat: 12, heatCap: 10 })
        .ok
    ).toBe(true)
  })
})

describe('a Bio-Chassis overloads on its own table (We Were Here First p.79)', () => {
  const fleshripper = mechFixture({ id: 'bio', chassisRef: 'fleshripper', currentHeat: 4 })

  test("a Push's Bio-Overload shuts the chassis down and leaves its SP", () => {
    const pushed = mechPush(fleshripper, undefined, seqRoll([2, 12]))
    expect(pushed?.effect.result.outcome).toBe('bio-overload')
    expect(pushed?.patch).toMatchObject({ currentHeat: 6, conditions: ['Shutdown', 'Vulnerable'] })
    // The Fleshripper's 50 SP, untouched: the Heat is the Pilot's.
    expect(pushed?.patch.currentSP).toBe(50)
    expect(pushed?.text).toContain('Bio-Chassis Overload Table 12: BIO-OVERLOAD')
  })

  test("the Heat burns the Pilot, and a Pilot Overload is the Pilot's Injury", () => {
    const pilot = pilotFixture({ id: 'p', currentHP: 10 })
    const burnt = mechPush(fleshripper, undefined, seqRoll([2, 12]))
    expect(burnt && pilotOverloadPatch(pilot, null, burnt.effect)).toEqual({ currentHP: 4 })
    const hurt = mechPush(fleshripper, undefined, seqRoll([2, 4]))
    expect(hurt && pilotOverloadPatch(pilot, null, hurt.effect)).toEqual({
      injuries: [{ severity: 'major', note: 'Bio-Chassis Overload Table' }]
    })
  })

  test("an unhurt pilot's HP starts from their Stat Training max (Tech 3 crawler: +4)", () => {
    const burnt = mechPush(fleshripper, undefined, seqRoll([2, 12]))
    const fresh = pilotFixture({ id: 'p' })
    const tl1 = burnt && pilotOverloadPatch(fresh, null, burnt.effect)
    const tl3 = burnt && pilotOverloadPatch(fresh, { techLevel: 3 }, burnt.effect)
    expect((tl3?.currentHP ?? 0) - (tl1?.currentHP ?? 0)).toBe(4)
  })

  test("a mech's Reactor Overload leaves the Pilot alone", () => {
    const { effect } = heatCheckOncePatch({
      heat: 6,
      currentSP: 10,
      conditions: [],
      roll: seqRoll([3, 15])
    })
    expect(pilotOverloadPatch(pilotFixture({ id: 'p' }), null, effect)).toBeNull()
  })
})
