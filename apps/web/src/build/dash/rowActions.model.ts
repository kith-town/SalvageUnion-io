/**
 * The actions a row's rules print (`RowRules`): the entity's own, which the row
 * itself uses, and every other one it grants, each a line with its own button.
 */

import type { RefMetaEntity } from 'salvageunion-reference'
import { SalvageUnionReference } from 'salvageunion-reference'

export function rowActions(entity: RefMetaEntity) {
  const actions = (SalvageUnionReference.resolveActions(entity) ?? []).filter(
    action => !action.hidden
  )
  return {
    own: actions.filter(action => action.name === entity.name),
    others: actions.filter(action => action.name !== entity.name)
  }
}

/** The names of the others: a row's own button leaves them to theirs. */
export const otherActionNames = (entity: RefMetaEntity | null | undefined): readonly string[] =>
  entity ? rowActions(entity).others.map(action => action.name) : []
