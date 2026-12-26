/**
 * Read stacks a Mech's copies as its pattern's page does (r7 G7): one line
 * "Armour Plating ×2", its Slots and SV for both.
 */

import { describe, expect, test } from 'bun:test'
import { getEntitySlug, SalvageUnionReference } from 'salvageunion-reference'
import { resolveSystemRef } from 'salvageunion-reference/rules'
import { itemEconomy } from '../../../lib/rules/mechItems'
import { itemRows, stackedRows, USES_AT } from '../itemRows'

describe('stackedRows', () => {
  test('copies of a part read as one counted line, in their first place', () => {
    const systems = ['armour-plating', 'floodlights', 'armour-plating']
    const mech = { systems, modules: [] }
    const rows = stackedRows(itemRows(mech, 'system'), mech, 'system')
    const plating = resolveSystemRef('armour-plating')
    expect(rows.map(row => row.name)).toEqual([
      `${plating?.name} ×2`,
      resolveSystemRef('floodlights')?.name
    ])
    expect(rows[0]?.cells[1]).toBe((plating?.slotsRequired ?? 0) * 2)
    expect(rows[0]?.cells[2]).toBe((plating?.salvageValue ?? 0) * 2)
  })

  test('a loadout of one of each is untouched', () => {
    const systems = ['armour-plating', 'floodlights']
    const mech = { systems, modules: [] }
    const rows = itemRows(mech, 'system')
    expect(stackedRows(rows, mech, 'system')).toEqual(rows)
  })

  test('a Damaged copy is a line of its own, beside the Intact ones', () => {
    const mech = {
      systems: ['armour-plating', 'armour-plating', 'armour-plating'],
      modules: [],
      systemConditions: { 'armour-plating#2': 'damaged' as const }
    }
    const rows = stackedRows(itemRows(mech, 'system'), mech, 'system')
    const name = resolveSystemRef('armour-plating')?.name
    expect(rows.map(row => row.name)).toEqual([`${name} ×2`, name])
    expect(rows[0]?.stamp).toBeUndefined()
    expect(rows[1]?.stamp).toBeDefined()
  })

  test('copies with different Uses left are lines of their own, each with its count', () => {
    const item = SalvageUnionReference.Systems.all().find(each => itemEconomy(each).maxUses > 1)
    if (item === undefined) throw new Error('no System with Uses')
    const fitted = getEntitySlug(item)
    const max = itemEconomy(item).maxUses
    const mech = { systems: [fitted, fitted], modules: [], itemUses: { [`${fitted}#2`]: 1 } }
    const rows = stackedRows(itemRows(mech, 'system'), mech, 'system')
    expect(rows.map(row => row.cells[USES_AT])).toEqual([`${max}/${max}`, `1/${max}`])
  })
})
