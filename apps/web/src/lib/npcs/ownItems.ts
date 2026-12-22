/**
 * The Systems and Modules a denizen carries itself: a drone's entry lists its
 * gun there and no action of its own (Core Book p.294). By name, in its own
 * order, each as often as it is listed; a Module filed under its Systems is
 * found all the same.
 */

import type { RefMetaEntity } from 'salvageunion-reference'
import { SalvageUnionReference } from 'salvageunion-reference'

const SCHEMAS = ['systems', 'modules'] as const

export function ownItems(entity: object): (RefMetaEntity & { name: string })[] {
  return SCHEMAS.flatMap(key => {
    const names: unknown = (entity as Record<string, unknown>)[key]
    if (!Array.isArray(names)) return []
    return names.flatMap(name => {
      if (typeof name !== 'string') return []
      const item =
        SalvageUnionReference.getByNameIn(key, name) ??
        SalvageUnionReference.getByNameIn(key === 'systems' ? 'modules' : 'systems', name)
      return item ? [item] : []
    })
  })
}
