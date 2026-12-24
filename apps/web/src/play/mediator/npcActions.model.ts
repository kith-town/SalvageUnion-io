/** What an Opposition unit is, and what its pattern installs. Pure apart from the reference lookups. */

import type { RefMetaEntity } from 'salvageunion-reference'
import { SalvageUnionReference } from 'salvageunion-reference'
import type { TrayNpc } from './opposition.model'

/** A pattern's System or Module by its printed name. */
export function patternItem(schema: 'systems' | 'modules', name: string): RefMetaEntity | null {
  return SalvageUnionReference.getByNameIn(schema, name) ?? null
}

/** The names a pattern installs, in its order, for one schema. */
export function installed(pattern: TrayNpc['pattern'], key: 'systems' | 'modules'): string[] {
  if (pattern === null || !(key in pattern)) return []
  const list = (pattern as Record<string, unknown>)[key]
  if (!Array.isArray(list)) return []
  return list.flatMap((item: unknown) => {
    if (typeof item === 'string') return [item]
    if (item && typeof item === 'object' && 'name' in item && typeof item.name === 'string') {
      return [item.name]
    }
    return []
  })
}

/**
 * What an NPC is, as its chip says it: NPC, Mech, Squad, Bio-Titan, …
 * One of the Mediator's own designs is the kind it was built from.
 */
export function npcKind(
  npc: Pick<TrayNpc, 'refSchema'> & Partial<Pick<TrayNpc, 'builtKind'>>
): string {
  switch (npc.builtKind ?? npc.refSchema) {
    case 'chassis':
      return 'Mech'
    case 'squads':
      return 'Squad'
    case 'creatures':
      return 'Creature'
    case 'vehicles':
      return 'Vehicle'
    case 'drones':
      return 'Drone'
    case 'bio-titans':
      return 'Bio-Titan'
    case 'meld':
      return 'Meld'
    default:
      return 'NPC'
  }
}
