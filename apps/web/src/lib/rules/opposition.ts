/**
 * What an encounter's opponent tracks: HP or SP, and how much
 * (`play/mediator/opposition.model.ts`). Pure apart from the reference lookups.
 */

import type { RefEntity } from 'salvageunion-reference'
import { getEntitySlug, getHitPoints, getStructurePoints, nameToSlug } from 'salvageunion-reference'
import { mechMaxSP } from 'salvageunion-reference/rules'

/** A drawn pattern, whose loadout (if it lists one) is item names. */
type DrawnLoadout = object | null

/** The slugs of the items a drawn pattern lists under `key`. */
function loadoutSlugs(loadout: DrawnLoadout, key: 'systems' | 'modules'): string[] {
  const items = loadout !== null && key in loadout ? (loadout as Record<string, unknown>)[key] : []
  return Array.isArray(items)
    ? items.flatMap(item =>
        typeof item?.name === 'string' ? [nameToSlug(item.name as string)] : []
      )
    : []
}

/**
 * A chassis drawn with a loadout reads the Max SP a mech of that pattern
 * would (its installed contributions included, `mechMaxSP`), so an NPC and a
 * PC of one pattern agree. Null for anything that is not a chassis.
 */
function chassisMaxSP(entity: RefEntity, loadout: DrawnLoadout): number | null {
  if (!('energyPoints' in entity) || !('heatCapacity' in entity)) return null
  if (typeof entity.energyPoints !== 'number' || typeof entity.heatCapacity !== 'number')
    return null
  const mech = {
    chassisRef: getEntitySlug(entity),
    systems: loadoutSlugs(loadout, 'systems'),
    modules: loadoutSlugs(loadout, 'modules')
  }
  return mechMaxSP(mech, entity as Parameters<typeof mechMaxSP>[1])
}

/** A reference entity's HP or SP, whichever it tracks; a chassis's over its drawn loadout. */
export function trackOf(
  entity: RefEntity,
  loadout: DrawnLoadout = null
): { maxHp: number; statKind: 'hp' | 'sp' } {
  const mechSp = chassisMaxSP(entity, loadout)
  if (mechSp !== null) return { maxHp: mechSp, statKind: 'sp' }
  const structurePoints = getStructurePoints(entity)
  if (structurePoints !== undefined) return { maxHp: structurePoints, statKind: 'sp' }
  const hitPoints = getHitPoints(entity)
  if (hitPoints !== undefined) return { maxHp: hitPoints, statKind: 'hp' }
  return { maxHp: 0, statKind: 'hp' }
}
