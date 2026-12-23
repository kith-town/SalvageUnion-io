/**
 * Hard rule R11: a Live Sheet's vitals are named from one map. This keeps
 * its book stats equal to the names `bookStats` prints on a Page.
 */
import { describe, expect, test } from 'bun:test'
import { STAT_LABELS } from 'salvageunion-reference'
import { SHEET_VITALS, vitalName, vitalWords } from '../sheetVitals.model'

describe('the one vitals map', () => {
  test('the book stats are the book’s words', () => {
    expect(SHEET_VITALS.hp).toEqual(STAT_LABELS.hitPoints)
    expect(SHEET_VITALS.sp).toEqual(STAT_LABELS.structurePoints)
    expect(SHEET_VITALS.ep).toEqual(STAT_LABELS.energyPoints)
    expect(SHEET_VITALS.heat).toEqual(STAT_LABELS.heatCapacity)
  })

  test('a gauge stamps the short label and captions the full words', () => {
    expect(vitalWords('sp')).toEqual({ label: 'SP', subLabel: 'Structure Points' })
  })

  test("Heat's controls move the Heat, never its Capacity (r8 E10)", () => {
    expect(vitalName('heat')).toBe('Heat')
    expect(vitalName('sp')).toBe('Structure Points')
  })
})
