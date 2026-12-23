/**
 * What an item's line prints for its Range or its Damage. An item states them
 * itself, or as keywords its choices and Tech Level fill in (a Custom Sniper
 * Rifle), or on the one action it is used by (a Steel Billy Club's Melee
 * Armament). Actions that differ print nothing: the open row lists each.
 */

import type { EntityModel, RefMetaEntity } from 'salvageunion-reference'
import { SalvageUnionReference, toEntityModel } from 'salvageunion-reference'

type Reach = 'range' | 'damage'

/** A model's own Range or Damage: its fact, or the keyword its text states it by. */
export function stated(model: EntityModel, key: Reach): string {
  const fact = model.facts.find(entry => entry.key === key)
  if (fact) return String(fact.shortValue ?? fact.value)
  const keyword = model.traits.find(trait => trait.name.toLowerCase() === key)
  return keyword?.param === undefined ? '' : String(keyword.param)
}

export function itemFact(
  entity: RefMetaEntity | null | undefined,
  model: EntityModel | undefined,
  key: Reach
): string {
  if (!entity || !model) return ''
  const own = stated(model, key)
  if (own !== '') return own
  const actions = (SalvageUnionReference.resolveActions(entity) ?? [])
    .filter(action => !action.hidden)
    .map(action => toEntityModel(action))
  const armed = actions.filter(action => stated(action, 'damage') !== '')
  const values = new Set((armed.length > 0 ? armed : actions).map(action => stated(action, key)))
  const [only = ''] = values
  return values.size === 1 ? only : ''
}
