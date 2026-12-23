/** Copies of one System or Module keep their own condition and Uses (`itemCopies.ts`). */
import { describe, expect, test } from 'bun:test'
import {
  addCopy,
  addedCopy,
  additionTakenBack,
  copiesOf,
  copyKeys,
  copyPlace,
  keptWithLoadout,
  removalMadeAgain,
  removalTakenBack,
  removeCopy,
  removedCopy,
  restoreCopy,
  sameCopies,
  sameValue,
  slugOfCopy,
  withoutCopy
} from '../itemCopies'

describe('copies of one item', () => {
  test('the first keeps the bare slug, each after it is numbered, and a key names its slug', () => {
    const keys = copyKeys(['laser', 'plating', 'laser', 'laser'])
    expect(keys).toEqual(['laser', 'plating', 'laser#2', 'laser#3'])
    expect(keys.map(slugOfCopy)).toEqual(['laser', 'plating', 'laser', 'laser'])
  })

  test('taking one off drops its own entry and moves the later copies down', () => {
    const slugs = ['laser', 'laser', 'plating', 'laser']
    const map = { laser: 1, 'laser#3': 3, plating: 9 }
    expect(withoutCopy(map, slugs, 0)).toEqual({ 'laser#2': 3, plating: 9 })
    expect(withoutCopy(map, slugs, 1)).toEqual({ laser: 1, 'laser#2': 3, plating: 9 })
    expect(withoutCopy(map, slugs, 3)).toEqual({ laser: 1, plating: 9 })
  })

  test('a map with nothing of that item is handed back as it was', () => {
    const map = { plating: 9 }
    expect(withoutCopy(map, ['laser', 'plating'], 0)).toBe(map)
    expect(withoutCopy(undefined, ['laser'], 0)).toBeUndefined()
  })

  test('removing writes only the fields that change', () => {
    const unit = {
      systems: ['laser', 'laser'],
      modules: ['scanner'],
      systemConditions: { 'laser#2': 'damaged' as const },
      itemUses: { scanner: 1 }
    }
    expect(removeCopy(unit, 'system', 0)).toEqual({
      systems: ['laser'],
      systemConditions: { laser: 'damaged' }
    })
    expect(removeCopy(unit, 'module', 0)).toEqual({ modules: [], itemUses: {} })
  })

  test('the options picked go with the last copy only', () => {
    const itemChoices = { turret: { model: ['Laser'] } }
    const two = { systems: ['turret', 'turret'], modules: [], itemChoices }
    expect(removeCopy(two, 'system', 0)).toEqual({ systems: ['turret'] })
    expect(removeCopy({ ...two, systems: ['turret'] }, 'system', 0)).toEqual({
      systems: [],
      itemChoices: {}
    })
  })

  test('one put on is Intact with full Uses, whatever an older removal left under its key', () => {
    const unit = {
      systems: [],
      modules: [],
      systemConditions: { laser: 'destroyed' as const, plating: 'damaged' as const },
      itemUses: { laser: 0 }
    }
    expect(addCopy(unit, 'system', 'laser')).toEqual({
      systems: ['laser'],
      systemConditions: { plating: 'damaged' },
      itemUses: {}
    })
    expect(addCopy(unit, 'module', 'scanner')).toEqual({ modules: ['scanner'] })
  })

  test('a copy put back moves the later ones up, each with what it holds by then', () => {
    const was = {
      systems: ['laser', 'laser'],
      modules: [],
      systemConditions: { laser: 'damaged' as const },
      itemUses: { 'laser#2': 3 }
    }
    const now = { ...was, ...removeCopy(was, 'system', 0) }
    expect(now).toMatchObject({ systemConditions: {}, itemUses: { laser: 3 } })
    const since = { ...now, systemConditions: { laser: 'destroyed' as const } }
    expect(restoreCopy(since, was, 'system', 0)).toEqual({
      systems: ['laser', 'laser'],
      systemConditions: { laser: 'damaged', 'laser#2': 'destroyed' },
      itemUses: { 'laser#2': 3 }
    })
    const itemChoices = { laser: { model: ['A'] } }
    expect(
      restoreCopy({ systems: [], modules: [] }, { ...was, itemChoices }, 'system', 1)
    ).toMatchObject({ systems: ['laser'], itemUses: { laser: 3 }, itemChoices })
  })

  test('a copy goes back beside what it stood by, though others came off since', () => {
    const was = { systems: ['pod', 'laser', 'arm', 'laser'], modules: [] }
    const since = { systems: ['laser', 'arm'], modules: [], itemUses: { laser: 2 } }
    expect(restoreCopy(since, was, 'system', 3)).toEqual({
      systems: ['laser', 'arm', 'laser']
    })
    expect(restoreCopy(since, was, 'system', 0)).toEqual({ systems: ['pod', 'laser', 'arm'] })
  })

  test('an addition taken back leaves no condition or Uses behind', () => {
    const unit = {
      systems: ['laser', 'laser'],
      modules: [],
      systemConditions: { 'laser#2': 'damaged' as const },
      itemUses: { laser: 3, 'laser#2': 0 }
    }
    const before = { systems: ['laser'] }
    const after = { systems: ['laser', 'laser'] }
    expect(additionTakenBack(unit, before, after)).toEqual({
      systems: ['laser'],
      systemConditions: {},
      itemUses: { laser: 3 }
    })
    expect(additionTakenBack({ systems: [], modules: [] }, before, after)).toBeNull()
    expect(additionTakenBack(unit, after, before)).toBeNull()
  })

  test('a new loadout keeps the entries of the copies it still has, and a part it gains is Intact', () => {
    const unit = {
      systems: ['laser', 'laser'],
      modules: ['scanner'],
      systemConditions: { laser: 'damaged' as const, 'laser#2': 'destroyed' as const },
      itemUses: { scanner: 1 }
    }
    expect(keptWithLoadout(unit, { systems: ['laser'], modules: ['scanner'] })).toEqual({
      systemConditions: { laser: 'damaged' }
    })
    expect(keptWithLoadout(unit, unit)).toEqual({})
    const stale = { systems: [], modules: [], systemConditions: { laser: 'destroyed' as const } }
    expect(keptWithLoadout(stale, { systems: ['laser'], modules: [] })).toEqual({
      systemConditions: {}
    })
  })

  test('a key names the same copy until one of its slug goes on or comes off', () => {
    const was = { systems: ['laser', 'laser'], modules: ['laser', 'scanner'] }
    expect(copiesOf(was, 'laser')).toBe(3)
    expect(
      sameCopies({ systems: ['laser', 'laser', 'arm'], modules: ['laser'] }, was, 'laser#2')
    ).toBe(true)
    expect(sameCopies({ systems: ['laser'], modules: ['laser'] }, was, 'laser#2')).toBe(false)
  })

  test('two values are the same by what they hold, in any order of keys', () => {
    expect(sameValue({ a: [1, 2], b: { c: null } }, { b: { c: null }, a: [1, 2] })).toBe(true)
    expect(sameValue({ a: 1 }, { a: 1, b: 2 })).toBe(false)
    expect(sameValue([1, 2], [2, 1])).toBe(false)
    expect(sameValue(null, {})).toBe(false)
    expect(sameValue(1, '1')).toBe(false)
  })

  test('a copy’s place is found again after others came off, or none where all have', () => {
    const was = { systems: ['laser', 'arm', 'laser', 'laser'], modules: [] }
    const now = (systems: string[]) => ({ systems, modules: [] })
    expect(copyPlace(now(['pod', 'laser', 'laser', 'laser']), was, 'system', 2)).toBe(2)
    expect(copyPlace(now(['laser']), was, 'system', 3)).toBe(0)
    // One ahead of it has come off: it stands a copy sooner.
    expect(copyPlace(now(['laser', 'laser']), was, 'system', 2, 1)).toBe(0)
    expect(copyPlace(now(['arm']), was, 'system', 2)).toBeUndefined()
  })
})

describe('an older write, read again', () => {
  // The first of two lasers came off, the second keeping its condition.
  const before = {
    systems: ['laser', 'laser'],
    systemConditions: { laser: 'damaged' as const, 'laser#2': 'destroyed' as const }
  }
  const after = { systems: ['laser'], systemConditions: { laser: 'destroyed' as const } }

  test('a removal is known by what it moved, and by nothing else', () => {
    expect(removedCopy(before, after)).toMatchObject({ kind: 'system', index: 0 })
    expect(
      removedCopy(before, { systems: ['laser'], systemConditions: { laser: 'damaged' } })
    ).toMatchObject({ index: 1 })
    expect(removedCopy({ modules: ['scanner'] }, { modules: [] })).toMatchObject({ kind: 'module' })
    // An addition, both lists at once, a repaired copy beside it, and no list at all.
    expect(removedCopy(after, before)).toBeNull()
    expect(removedCopy({ systems: ['a'], modules: ['b'] }, { systems: [], modules: [] })).toBeNull()
    expect(
      removedCopy(before, { systems: ['laser'], systemConditions: { laser: 'intact' } })
    ).toBeNull()
    expect(removedCopy(before, { systemConditions: {} })).toBeNull()
  })

  test('taken back, the copy returns with its mark and the others keep theirs of now', () => {
    const now = {
      systems: ['laser', 'arm'],
      modules: [],
      systemConditions: { laser: 'intact' as const }
    }
    expect(removalTakenBack(now, before, after)).toEqual({
      systems: ['laser', 'laser', 'arm'],
      systemConditions: { laser: 'damaged', 'laser#2': 'intact' }
    })
    expect(removalTakenBack(now, after, before)).toBeNull()
  })

  test('made again, it takes that copy off as it is now, or nothing where none is left', () => {
    const now = {
      systems: ['laser', 'laser'],
      modules: [],
      systemConditions: { 'laser#2': 'damaged' as const }
    }
    expect(removalMadeAgain(now, before, after)).toEqual({
      systems: ['laser'],
      systemConditions: { laser: 'damaged' }
    })
    expect(removalMadeAgain({ systems: ['arm'], modules: [] }, before, after)).toEqual({})
    expect(removalMadeAgain(now, after, before)).toBeNull()
  })

  test('an addition’s copy is found by the number the caller knows it by', () => {
    const now = { systems: [], modules: ['scanner', 'pod', 'scanner'] }
    const added = [{ modules: ['scanner'] }, { modules: ['scanner', 'scanner'] }] as const
    expect(addedCopy(now, ...added)).toEqual({ kind: 'module', index: 2 })
    expect(addedCopy(now, ...added, () => 1)).toEqual({ kind: 'module', index: 0 })
    expect(addedCopy(now, {}, { itemUses: {} })).toBeNull()
  })
})
