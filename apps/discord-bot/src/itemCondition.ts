import type { EntityBody } from 'game-domain/botWire'
import type { ItemCondition } from 'salvageunion-reference'

/** Item condition as stored on a mech body, by each copy's key (`copyKeys`). */
export function conditionOf(body: EntityBody, key: string, copy: string): ItemCondition {
  const map = body[key]
  if (map === null || typeof map !== 'object') return 'intact'
  const value = (map as Record<string, unknown>)[copy]
  return value === 'damaged' || value === 'destroyed' ? value : 'intact'
}
