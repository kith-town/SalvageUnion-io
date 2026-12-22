/**
 * Plain field extractors: read one property straight off an entity, narrowing
 * it to the type the reference data promises and returning `undefined` when the
 * entity does not carry it.
 *
 * Every function here is total, synchronous and dependency-free — nothing in
 * this module consults the ORM, the action map, or another entity. Anything
 * that has to RESOLVE something (an action name, a self-action fallback, a
 * pattern) lives in `actionResolution.ts` or `patterns.ts` instead.
 *
 * The package barrel (`lib/index.ts`) re-exports, by name, only what
 * consumers import.
 */

import type { RefMetaEntity, RefObjectGrant } from './schemas/index'

// ============================================================================
// PROPERTY EXTRACTORS
// ============================================================================

/**
 * Extract tech level from an entity
 * @param entity - The entity to extract from
 * @returns The tech level (number, 'B', 'N', 'C') or undefined
 */

export function getTechLevel(entity: RefMetaEntity): number | 'B' | 'N' | 'C' | undefined {
  if ('techLevel' in entity) {
    const techLevel = entity.techLevel
    if (
      typeof techLevel === 'number' ||
      techLevel === 'B' ||
      techLevel === 'N' ||
      techLevel === 'C'
    ) {
      return techLevel
    }
  }
  return undefined
}

/**
 * The floor under a 'C' (Crawler) Tech Level: Mecha Companion's "Tech 3
 * minimum" (Core Book p.68). Undefined on everything else.
 */
export function getMinimumTechLevel(entity: RefMetaEntity): number | undefined {
  return 'minimumTechLevel' in entity && typeof entity.minimumTechLevel === 'number'
    ? entity.minimumTechLevel
    : undefined
}

/**
 * The Tech Level a 'C' (Crawler) item reads at a known crawler level: the
 * crawler's, never under the item's floor. Every other level is itself.
 */
export function crawlerTechLevelOf(
  entity: RefMetaEntity,
  crawlerTechLevel: number
): number | 'B' | 'N' | 'C' | undefined {
  const level = getTechLevel(entity)
  if (level !== 'C') return level
  return Math.max(crawlerTechLevel, getMinimumTechLevel(entity) ?? 1)
}

/**
 * A Tech Level as a chip or band prints it: the numeral, or "CL" (Crawler
 * Level) for the class-granted gear's (with its floor, "CL 3+").
 * Bio and Nanite keep their own spellings at each call site.
 */
export function techLevelLabel(level: number | 'B' | 'N' | 'C', minimum?: number): string {
  if (level !== 'C') return String(level)
  return minimum ? `CL ${minimum}+` : 'CL'
}

/**
 * Extract tech level from an entity as a numeric value
 * Normalizes 'B' and 'N' to 1, and 'C' to its floor, for math operations
 * @param entity - The entity to extract from
 * @returns The tech level as a number or undefined
 */

export function getTechLevelNumber(entity: RefMetaEntity): number | undefined {
  if ('techLevel' in entity) {
    const techLevel = entity.techLevel
    if (typeof techLevel === 'number') {
      return techLevel
    }
    if (techLevel === 'B' || techLevel === 'N') {
      return 1
    }
    // The crawler's level, unknown here: its floor (Mecha Companion's 3, else 1).
    if (techLevel === 'C') {
      return getMinimumTechLevel(entity) ?? 1
    }
  }
  return undefined
}

/**
 * Extract salvage value from an entity
 * @param entity - The entity to extract from
 * @returns The salvage value or undefined
 */

export function getSalvageValue(entity: RefMetaEntity): number | undefined {
  return 'salvageValue' in entity && typeof entity.salvageValue === 'number'
    ? entity.salvageValue
    : undefined
}

/**
 * Extract slots required from an entity
 * @param entity - The entity to extract from
 * @returns The slots required or undefined
 */

export function getSlotsRequired(entity: RefMetaEntity): number | undefined {
  return 'slotsRequired' in entity && typeof entity.slotsRequired === 'number'
    ? entity.slotsRequired
    : undefined
}

/**
 * Extract page reference from an entity
 * @param entity - The entity to extract from
 * @returns The page number or undefined
 */

export function getPageReference(entity: RefMetaEntity): number | undefined {
  return 'page' in entity && typeof entity.page === 'number' ? entity.page : undefined
}

/**
 * Whether an NPC or a squad takes SP though its data writes the figure as
 * `hitPoints` (`damageType`: a Drone Squadron, an Android).
 */
function takesStructureDamage(entity: RefMetaEntity): boolean {
  return 'damageType' in entity && entity.damageType === 'SP' && 'hitPoints' in entity
}

/**
 * Extract structure points from an entity: its own, or the figure of an NPC
 * or squad that takes SP (`damageType`).
 * @param entity - The entity to extract from
 * @returns The structure points or undefined
 */

export function getStructurePoints(entity: RefMetaEntity): number | undefined {
  if ('structurePoints' in entity && typeof entity.structurePoints === 'number')
    return entity.structurePoints
  return takesStructureDamage(entity) &&
    'hitPoints' in entity &&
    typeof entity.hitPoints === 'number'
    ? entity.hitPoints
    : undefined
}

/**
 * Extract energy points from an entity
 * @param entity - The entity to extract from
 * @returns The energy points or undefined
 */

export function getEnergyPoints(entity: RefMetaEntity): number | undefined {
  return 'energyPoints' in entity && typeof entity.energyPoints === 'number'
    ? entity.energyPoints
    : undefined
}

/**
 * Extract heat capacity from an entity
 * @param entity - The entity to extract from
 * @returns The heat capacity or undefined
 */

export function getHeatCapacity(entity: RefMetaEntity): number | undefined {
  return 'heatCapacity' in entity && typeof entity.heatCapacity === 'number'
    ? entity.heatCapacity
    : undefined
}

/**
 * Extract system slots from an entity
 * @param entity - The entity to extract from
 * @returns The number of system slots or undefined
 */

export function getSystemSlots(entity: RefMetaEntity): number | undefined {
  return 'systemSlots' in entity && typeof entity.systemSlots === 'number'
    ? entity.systemSlots
    : undefined
}

/**
 * Extract module slots from an entity
 * @param entity - The entity to extract from
 * @returns The number of module slots or undefined
 */

export function getModuleSlots(entity: RefMetaEntity): number | undefined {
  return 'moduleSlots' in entity && typeof entity.moduleSlots === 'number'
    ? entity.moduleSlots
    : undefined
}

/**
 * Extract cargo capacity from an entity
 * @param entity - The entity to extract from
 * @returns The cargo capacity or undefined
 */

export function getCargoCapacity(entity: RefMetaEntity): number | undefined {
  return 'cargoCapacity' in entity && typeof entity.cargoCapacity === 'number'
    ? entity.cargoCapacity
    : undefined
}

/**
 * Extract a Union Crawler tech level's Upkeep Cost — the Scrap (of the Crawler's
 * own Tech Level) it costs to keep running through a Downtime.
 * @param entity - The entity to extract from
 * @returns The upkeep cost or undefined
 */

export function getUpkeepCost(entity: RefMetaEntity): number | undefined {
  return 'upkeepCost' in entity && typeof entity.upkeepCost === 'number'
    ? entity.upkeepCost
    : undefined
}

/**
 * Extract a Union Crawler tech level's Upgrade Cost — the Upgrade Pool total
 * that unlocks the next Tech Level. `null` in the data at the MAXIMUM tier
 * (there is nothing to upgrade to), which reads back as `undefined` here so the
 * stat simply does not render.
 * @param entity - The entity to extract from
 * @returns The upgrade cost, or undefined at the maximum tech level
 */

export function getUpgradeCost(entity: RefMetaEntity): number | undefined {
  return 'upgradeCost' in entity && typeof entity.upgradeCost === 'number'
    ? entity.upgradeCost
    : undefined
}

/**
 * Extract hit points from an entity
 * Used for NPCs, Creatures, Squads, and Meld. One that takes SP has none
 * (`getStructurePoints`).
 * @param entity - The entity to extract from
 * @returns The hit points or undefined
 */

export function getHitPoints(entity: RefMetaEntity): number | undefined {
  if (takesStructureDamage(entity)) return undefined
  return 'hitPoints' in entity && typeof entity.hitPoints === 'number'
    ? entity.hitPoints
    : undefined
}

/**
 * Extract blackMarket flag from an entity
 * @param entity - The entity to extract from
 * @returns True if the entity is from the Black Market, false if not, undefined if not present
 */

export function getBlackMarket(entity: RefMetaEntity): boolean | undefined {
  return 'blackMarket' in entity && typeof entity.blackMarket === 'boolean'
    ? entity.blackMarket
    : undefined
}

// ============================================================================
// ADDITIONAL PROPERTY EXTRACTORS
// ============================================================================

/**
 * Extract content from an entity
 * @param entity - The entity to extract from
 * @returns The content or undefined
 */

export function getContent(entity: RefMetaEntity): unknown | undefined {
  return 'content' in entity ? entity.content : undefined
}

/**
 * Extract name from an entity
 * @param entity - The entity to extract from
 * @returns The name or undefined
 */

export function getName(entity: RefMetaEntity): string | undefined {
  return 'name' in entity && typeof entity.name === 'string' ? entity.name : undefined
}

/**
 * Extract source from an entity
 * @param entity - The entity to extract from
 * @returns The source or undefined
 */

export function getSource(entity: RefMetaEntity): string | undefined {
  return 'source' in entity && typeof entity.source === 'string' ? entity.source : undefined
}

/**
 * Every book an entity is printed in: its own source first, then each reprint
 * (`additionalSources`), once each. A Starter Set reprint of a Workshop Manual
 * system is in the Starter Set too, so a source filter asks this, not `getSource`.
 * @param entity - The entity to extract from
 * @returns The sources, primary first
 */

export function getSources(entity: RefMetaEntity): string[] {
  const sources = new Set<string>()
  const primary = getSource(entity)
  if (primary) sources.add(primary)
  const reprints = 'additionalSources' in entity ? entity.additionalSources : undefined
  if (Array.isArray(reprints)) {
    for (const reprint of reprints) {
      if (typeof reprint?.source === 'string') sources.add(reprint.source)
    }
  }
  return [...sources]
}

/**
 * Extract booklet code from an entity (e.g. "CR" / "PH" / "PC" / "CB" for SUSS).
 * Only meaningful when the primary source is a multi-booklet product.
 * @param entity - The entity to extract from
 * @returns The booklet code or undefined
 */

export function getBooklet(entity: RefMetaEntity): string | undefined {
  return 'booklet' in entity && typeof entity.booklet === 'string' ? entity.booklet : undefined
}

/**
 * Extract tree from an entity
 * @param entity - The entity to extract from
 * @returns The tree or undefined
 */

export function getTree(entity: RefMetaEntity): unknown | undefined {
  return 'tree' in entity ? entity.tree : undefined
}

/**
 * Extract bioSalvageValue from an entity
 * @param entity - The entity to extract from
 * @returns The bioSalvageValue or undefined
 */

export function getBioSalvageValue(entity: RefMetaEntity): number | undefined {
  return 'bioSalvageValue' in entity && typeof entity.bioSalvageValue === 'number'
    ? entity.bioSalvageValue
    : undefined
}

/**
 * Get display name from an entity
 * Falls back to name if displayName is not provided
 * @param entity - The entity to extract display name from
 * @returns The display name or name, or undefined if neither is present
 */

export function getReferenceEntityName(entity: RefMetaEntity): string | undefined {
  // Check for displayName first (for actions)
  if ('displayName' in entity && typeof entity.displayName === 'string') {
    return entity.displayName
  }

  // Fall back to name
  if ('name' in entity && typeof entity.name === 'string') {
    return entity.name
  }

  return undefined
}

/**
 * Get description from an entity
 * @param entity - The entity to extract description from
 * @returns The description or undefined if not an ability
 */

export function getDescription(entity: RefMetaEntity): string | undefined {
  // Only return description for abilities
  if ('description' in entity && typeof entity.description === 'string') {
    return entity.description
  }

  return undefined
}

/**
 * Get grants from an entity
 * @param entity - The entity to extract grants from
 * @returns The grants array or undefined if not present
 */

export function getGrants(entity: RefMetaEntity): RefObjectGrant[] | undefined {
  if ('grants' in entity && Array.isArray(entity.grants)) {
    return entity.grants
  }

  return undefined
}
