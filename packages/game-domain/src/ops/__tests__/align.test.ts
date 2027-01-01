import { expect, test } from 'bun:test'
import type { Body } from 'kithtown/saving'
import { clashesOf, merge3 } from 'kithtown/saving'
import { alignUnit } from '../align'

const merged = (base: Body, mine: Body, theirs: Body) => {
  const aligned = alignUnit(base, mine, theirs)
  return aligned.back(merge3(aligned.base, aligned.mine, aligned.theirs))
}
const clashes = (base: Body, mine: Body, theirs: Body) => {
  const aligned = alignUnit(base, mine, theirs)
  return clashesOf(aligned.base, aligned.mine, aligned.theirs).map(({ path }) => path.join('.'))
}

const two = {
  systems: ['red-laser', 'red-laser'],
  modules: ['comms'],
  systemConditions: { 'red-laser#2': 'damaged' },
  itemUses: { 'red-laser': 3, 'red-laser#2': 1, comms: 2 }
}

test('each side comes back as it was', () => {
  const body = {
    ...two,
    itemUses: { ...two.itemUses, gone: 4 },
    photo: { kind: 'upload', storageId: 'a' },
    conditions: ['Prone', 'Prone'],
    injuries: [{ severity: 'minor', note: 'Cut' }],
    cargoLots: [{ id: 'l', name: 'Crate' }],
    partners: [{ id: 'p', ...two }]
  }
  const { base, back } = alignUnit(body, body, {})
  expect(back(base)).toEqual(body)
})

test('a mark stays on its part when another screen takes off the one before it', () => {
  const mine = { ...two, itemUses: { ...two.itemUses, 'red-laser#2': 0 } }
  const theirs = {
    systems: ['red-laser'],
    modules: ['comms'],
    systemConditions: { 'red-laser': 'damaged' },
    itemUses: { 'red-laser': 1, comms: 2 }
  }
  const both = { ...theirs, itemUses: { 'red-laser': 0, comms: 2 } }
  expect(merged(two, mine, theirs)).toEqual(both)
  expect(merged(two, theirs, mine)).toEqual(both)
  expect(clashes(two, mine, theirs)).toEqual([])
  // So does one on a companion.
  const on = (loadout: Body) => ({ partners: [{ id: 'p', ...loadout }] })
  expect(merged(on(two), on(mine), on(theirs))).toEqual(on(both))
})

test('two marks on one part are the only clash, by the name it had', () => {
  const uses = (left: number) => ({ ...two, itemUses: { ...two.itemUses, 'red-laser#2': left } })
  expect(clashes(two, uses(0), uses(5))).toEqual(['systems.red-laser#2.uses'])
})

test('a list without ids takes what each side put on and off', () => {
  expect(
    merged(
      { conditions: ['Prone', 'Burn'], injuries: [] },
      { conditions: ['Burn'], injuries: [{ severity: 'minor', note: 'Cut' }] },
      { conditions: ['Prone', 'Burn', 'Jammed'], injuries: [{ severity: 'major', note: 'Burns' }] }
    )
  ).toEqual({
    conditions: ['Burn', 'Jammed'],
    injuries: [
      { severity: 'major', note: 'Burns' },
      { severity: 'minor', note: 'Cut' }
    ]
  })
})

test('a bay is told by its bay, so two changes in it are one bay', () => {
  const bays = (bay: Body) => ({ crawlerBays: [{ bayRef: 'mech-bay', ...bay }] })
  expect(merged(bays({}), bays({ npcName: 'Doc' }), bays({ condition: 'damaged' }))).toEqual(
    bays({ npcName: 'Doc', condition: 'damaged' })
  )
})

test('a photo and what an NPC was made from are one value each', () => {
  const ref = (schema: string, slug: string) => ({ templateRef: { schema, slug } })
  expect(merged(ref('npcs', 'a'), ref('npcs', 'b'), ref('squads', 'a'))).toEqual(ref('npcs', 'b'))
  expect(clashes(ref('npcs', 'a'), ref('npcs', 'b'), ref('squads', 'a'))).toEqual(['templateRef'])
})

test('a part left as the room has it is not written again', () => {
  const theirs = { ...two, systemConditions: {}, itemUses: { comms: 2, 'red-laser': 3 } }
  const both = merged(theirs, { ...theirs, name: 'Mule' }, theirs)
  expect(both.systemConditions).toBe(theirs.systemConditions)
  expect(both.itemUses).toBe(theirs.itemUses)
})

test('one of a part put on by each screen is two, and one both learn is one', () => {
  const lists = (...red: string[]) => ({ systems: red, equipment: red, abilities: red })
  const [none, one] = [lists(), lists('red-laser')]
  expect(merged(none, one, one)).toEqual({
    systems: ['red-laser', 'red-laser'],
    equipment: ['red-laser', 'red-laser'],
    abilities: ['red-laser']
  })
  expect(merged(one, one, none)).toEqual(none)
})

test('the picks of one choice are one value', () => {
  const pick = (...of: string[]) => ({ itemChoices: { mount: { arm: of } } })
  const lot = (...of: string[]) => ({
    cargoLots: [{ id: 'l', part: { slug: 'mount', choices: { arm: of } } }]
  })
  for (const make of [pick, lot]) {
    expect(merged(make('left'), make('right'), make('both'))).toEqual(make('right'))
    expect(clashes(make('left'), make('right'), make('both'))).toHaveLength(1)
    expect(merged(make('left'), make('right'), make('left'))).toEqual(make('right'))
  }
  expect(clashes({}, pick('left'), pick('right'))).toEqual(['itemChoices.mount.arm'])
})
