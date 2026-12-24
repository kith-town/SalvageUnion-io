/**
 * RowRules — What an opened row prints.
 *
 * A row's rules in full, in place under the row, as running text: the
 * entity's own action (its flavour, its effect), its roll table, then every
 * other action it grants as a named line with its Range, Damage and cost.
 * Nothing here is a card: the row above is the head, so the body needs none
 * (revision 2, rule 4). The name still Peeks and opens the Page.
 */

import type { ComponentProps } from 'react'
import type { EntityInstance, RefMetaEntity } from 'salvageunion-reference'
import { SalvageUnionReference, toEntityModel } from 'salvageunion-reference'
import { Content, EntityRollMini, factParts } from '../../components/index'
import { ProseSection } from '../../components/ProseSection'
import { useRollShortcut, useRollsInOnePlace } from '../roll/rollContext.model'
import { Cost } from './Cost'

type Body = ComponentProps<typeof Content>['body']

/** A model's facts as one quiet line: `Turn action, Medium Range, 5 SP damage, Explosive 1`. */
const marksOf = (model: ReturnType<typeof toEntityModel>): string =>
  factParts(model)
    .map(part => part.text)
    .join(', ')

/** The table an entity names as its own. */
const tableNameOf = (entity: RefMetaEntity): string | undefined =>
  'tableName' in entity && typeof entity.tableName === 'string' ? entity.tableName : undefined

export function RowRules({
  entity,
  instance,
  chassisName,
  item,
  itemKey
}: {
  entity: RefMetaEntity
  /** The carried item's picks and Tech Level: its marks read the player's item (R60). */
  instance?: EntityInstance
  /** A chassis ability names its chassis by a token; this fills it. */
  chassisName?: string
  /** The row's item, by its slug, where each of its actions has its own Use. */
  item?: string | undefined
  /** Which copy of it. */
  itemKey?: string
}) {
  // A table the sheet's own Roll rolls only reads here.
  const inOnePlace = useRollsInOnePlace()
  const shortcut = useRollShortcut()
  const model = toEntityModel(entity, instance)
  const actions = (SalvageUnionReference.resolveActions(entity) ?? []).filter(
    action => !action.hidden
  )
  const own = actions.filter(action => action.name === entity.name)
  const others = actions.filter(action => action.name !== entity.name)
  const ownContent =
    own.length > 0
      ? own.flatMap(action => action.content ?? [])
      : 'content' in entity && Array.isArray(entity.content)
        ? entity.content
        : []
  const marks = marksOf(model)
  return (
    <ProseSection own={entity.name}>
      <div className="su-row-rules">
        {marks !== '' && <p className="su-row-rules__marks">{marks}</p>}
        {ownContent.length > 0 && (
          <div className="su-row-rules__text">
            <Content
              body={ownContent as Body}
              fontSize="sm"
              {...(chassisName ? { chassisName } : {})}
            />
          </div>
        )}
        <EntityRollMini entity={entity} full disabled={inOnePlace(tableNameOf(entity))} />
        {/* The table an own action rolls on (Escape Hatch) rides in the row too. */}
        {own.map(action => (
          <EntityRollMini
            key={`roll-${action.id ?? action.name}`}
            entity={action as RefMetaEntity}
            full
            disabled={inOnePlace(action.tableName)}
          />
        ))}
        {others.map(action => {
          const actionModel = toEntityModel(action)
          const actionMarks = marksOf(actionModel)
          return (
            <div key={action.id ?? action.name} className="su-row-rules__action">
              <p className="su-row-rules__action-head">
                <b>{action.name}</b>
                {actionMarks !== '' && <span className="su-row-rules__marks">{actionMarks}</span>}
                {actionModel.cost && <Cost cost={actionModel.cost} />}
                {item !== undefined &&
                  shortcut({ slug: item, action: action.name, ...(itemKey ? { itemKey } : {}) })}
              </p>
              <div className="su-row-rules__text">
                <Content
                  body={(action.content ?? []) as Body}
                  fontSize="sm"
                  {...(chassisName ? { chassisName } : {})}
                />
              </div>
              <EntityRollMini
                entity={action as RefMetaEntity}
                full
                disabled={inOnePlace(action.tableName)}
              />
            </div>
          )
        })}
      </div>
    </ProseSection>
  )
}
