import { describe, expect, test } from 'bun:test'
import { recordLines } from '../logRecords.model'

const said = (field: string, before: unknown, after: unknown) =>
  (recordLines(field, before, after) ?? []).map(line =>
    'text' in line ? line.text : `${line.label}: ${line.before} to ${line.after}`
  )

describe('recordLines (UX audit 44)', () => {
  test('Scrap reads by its Tech Level, and only what moved', () => {
    expect(said('scrapPool', null, { tl1: 6 })).toEqual(['Tech 1 Scrap: 0 to 6'])
    expect(said('scrapPool', { tl1: 6, tl2: 1 }, { tl1: 6, tl2: 3, bio: 1 })).toEqual([
      'Tech 2 Scrap: 1 to 3',
      'Bio-Salvage: 0 to 1'
    ])
  })

  test('a part reads by its name and condition, a second copy by its number', () => {
    expect(said('systemConditions', null, { 'escape-hatch': 'damaged' })).toEqual([
      'Escape Hatch: Intact to Damaged'
    ])
    expect(said('equipmentConditions', { 'first-aid-kit#2': 'damaged' }, {})).toEqual([
      'First Aid Kit 2: Damaged to Intact'
    ])
  })

  test('Uses read as what is left', () => {
    expect(said('equipmentUses', null, { 'first-aid-kit': 2 })).toEqual([
      'First Aid Kit Uses left: all to 2'
    ])
  })

  test('one bay damaged is one line, not every bay', () => {
    const bays = [{ bayRef: 'mech-bay' }, { bayRef: 'armament-bay', npcName: 'Rook' }]
    expect(
      said('crawlerBays', bays, [
        bays[0],
        { ...bays[1], condition: 'damaged', npcDescription: 'x' }
      ])
    ).toEqual(['Armament Bay: Intact to Damaged', 'Armament Bay: details changed'])
  })

  test('a field that is one value is not a record', () => {
    expect(recordLines('currentHP', 3, 2)).toBeNull()
    expect(recordLines('name', 'A', 'B')).toBeNull()
  })
})
