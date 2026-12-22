/** A refused edit on the sheet as it is now: only what it moved, told by what differs. */

import { expect, test } from 'bun:test'
import { mechFixture, pilotFixture } from '../../../components/__tests__/fixtures'
import type { RefusedEdit } from '../../../replica/outbox'
import type { UnitsState } from '../../../replica/units'
import { refusedLines, refusedPatch } from '../refusedEdits.model'

type Body = Record<string, unknown>

const refused = (was: Body | undefined, after: Body, unit: 'pilot' | 'mech' = 'pilot') =>
  ({
    unit,
    refused: 'Changed first',
    ...(was === undefined ? {} : { was }),
    op: {
      id: 'o1',
      unitId: 'u1',
      baseSeq: 0,
      at: 1,
      kind: 'manual',
      source: 'test',
      patch: Object.fromEntries(Object.entries(after).filter(([, value]) => value !== undefined)),
      unset: Object.keys(after).filter(field => after[field] === undefined)
    }
  }) satisfies RefusedEdit

const lines = (edit: RefusedEdit, now: Body, named?: boolean) => {
  const held =
    edit.unit === 'pilot'
      ? { ...pilotFixture({ id: 'u1' }), ...now }
      : { ...mechFixture({ id: 'u1' }), ...now }
  const state = {
    softLinks: [],
    pilots: [],
    mechs: [],
    crawlers: [],
    npcs: [],
    get: () => held
  } as unknown as UnitsState
  return refusedLines(edit, state, named)
}

const rope = { id: 'r', name: 'Rope', slotCost: 1, qty: 3 }
const lamp = { id: 'l', name: 'Lamp', slotCost: 1 }
const flare = { id: 'f', name: 'Flare', slotCost: 1 }

test('a record names each thing that differs, by its key', () => {
  const edit = refused(
    { itemUses: { 'red-laser': 3 }, systemConditions: undefined },
    { itemUses: { 'red-laser': 2 }, systemConditions: { 'escape-hatch': 'damaged' } },
    'mech'
  )
  const now = { itemUses: { 'mini-mortar': 1 }, systemConditions: { 'red-laser': 'destroyed' } }
  expect(refusedPatch(edit, now)).toEqual({
    itemUses: { 'mini-mortar': 1, 'red-laser': 2 },
    systemConditions: { 'red-laser': 'destroyed', 'escape-hatch': 'damaged' }
  })
  expect(lines(edit, now)).toEqual([
    'Item uses, Red Laser: Full to 2',
    'System conditions, Escape Hatch: Intact to Damaged'
  ])
})

test("a list of things keeps the other screen's, down to one thing's own fields", () => {
  const edit = refused(
    { genericInventory: [rope, lamp] },
    { genericInventory: [{ ...rope, qty: 1 }, flare] }
  )
  const now = { genericInventory: [{ ...rope, note: 'Wet' }, lamp, { ...lamp, id: 'l2' }] }
  expect(refusedPatch(edit, now).genericInventory).toEqual([
    { ...rope, note: 'Wet', qty: 1 },
    { ...lamp, id: 'l2' },
    flare
  ])
  expect(lines(edit, now)).toEqual([
    'Generic inventory: Removed Lamp',
    'Generic inventory: Added Flare',
    'Generic inventory, Rope, Qty: 3 to 1'
  ])
})

test('a list without names says what each entry says', () => {
  const edit = refused(
    { injuries: undefined },
    { injuries: [{ severity: 'minor', note: 'Cut hand' }] }
  )
  const now = { injuries: [{ severity: 'major', note: 'Burns' }] }
  expect(refusedPatch(edit, now).injuries).toHaveLength(2)
  expect(lines(edit, now)).toEqual(['Injuries: Added minor Cut hand'])
})

test('what the sheet already shows is not made twice', () => {
  const edit = refused(
    { abilities: ['a', 'b'], genericInventory: [] },
    { abilities: ['a', 'c'], genericInventory: [rope] }
  )
  const now = { abilities: ['a', 'c', 'd'], genericInventory: [rope, lamp] }
  expect(refusedPatch(edit, now)).toEqual(now)
  expect(lines(edit, now)).toEqual([])
})

test('a field the edit cleared loses only what it held then', () => {
  const edit = refused({ equipmentUses: { a: 1 } }, { equipmentUses: undefined })
  expect(refusedPatch(edit, { equipmentUses: { a: 1, b: 2 } })).toEqual({ equipmentUses: { b: 2 } })
  expect(refusedPatch(edit, { equipmentUses: { a: 0 } })).toEqual({ equipmentUses: undefined })
})

test('a photo is one value, never half of two', () => {
  const upload = (storageId: string) => ({ kind: 'upload', storageId })
  const edit = refused({ photo: upload('one') }, { photo: upload('two') })
  const now = { photo: { kind: 'asset', path: 'a.webp' } }
  expect(refusedPatch(edit, now)).toEqual({ photo: upload('two') })
  expect(lines(edit, now)).toEqual(['Photo'])
})

test('one kept by an older version goes on whole, and its lines say so', () => {
  const edit = refused(undefined, { genericInventory: [rope] })
  const now = { genericInventory: [rope, lamp] }
  expect(refusedPatch(edit, now)).toEqual({ genericInventory: [rope] })
  expect(lines(edit, now)).toEqual(['Generic inventory: Removed Lamp'])
})

test("without the book's data, the fields alone", () => {
  const edit = refused({ itemUses: { a: 1 } }, { itemUses: { a: 0 } }, 'mech')
  expect(lines(edit, { itemUses: { a: 1 } }, false)).toEqual(['Item uses'])
})

test('a System removed leaves the copy after it in the condition it has now', () => {
  const edit = refused(
    { systems: ['red-laser', 'red-laser'], systemConditions: { 'red-laser#2': 'damaged' } },
    { systems: ['red-laser'], systemConditions: { 'red-laser': 'damaged' } },
    'mech'
  )
  // The second was repaired on another screen meanwhile.
  const now = {
    systems: ['red-laser', 'red-laser'],
    modules: [],
    systemConditions: { 'red-laser#2': 'intact' }
  }
  expect(refusedPatch(edit, now)).toEqual({
    systems: ['red-laser'],
    systemConditions: { 'red-laser': 'intact' }
  })
  expect(refusedPatch(edit, { systems: [], modules: [] })).toEqual({})
})

test('a mark on a part is not made again once a copy of it has come off: the key is another’s', () => {
  const lasers = { systems: ['red-laser', 'red-laser', 'red-laser'], modules: [] }
  const edit = refused(
    { ...lasers, systemConditions: { 'red-laser#3': 'damaged' } },
    { systemConditions: { 'red-laser#2': 'destroyed', 'red-laser#3': 'damaged' } },
    'mech'
  )
  const now = {
    systems: ['red-laser', 'red-laser'],
    modules: [],
    systemConditions: { 'red-laser#2': 'damaged' }
  }
  expect(refusedPatch(edit, now)).toEqual({ systemConditions: { 'red-laser#2': 'damaged' } })
  expect(lines(edit, now)).toEqual([])
  // The copies as they were: the mark goes on.
  expect(refusedPatch(edit, { ...lasers })).toEqual({
    systemConditions: { 'red-laser#2': 'destroyed' }
  })
})

test('one of several copies of a part goes by its name and number, not its key', () => {
  const edit = refused(
    { systemConditions: undefined },
    { systemConditions: { 'red-laser#2': 'damaged' } },
    'mech'
  )
  expect(lines(edit, { systemConditions: {} }).join()).toContain('Red Laser #2: ')
})
