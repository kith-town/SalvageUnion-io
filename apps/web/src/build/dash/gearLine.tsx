/** The lines under a printed pilot's item: what it takes to use, its slots, each action it gives. */

import type { ReactNode } from 'react'
import type { RefMetaEntity } from 'salvageunion-reference'
import { SalvageUnionReference, toEntityModel } from 'salvageunion-reference'
import { factParts } from '../../components/index'
import { buildSheetCopy } from '../../messages/build-sheet'

/** The line under an item's name: its action, and how many slots it fills unless that is one. */
export const gearLine = (action: string, slots: number): string =>
  [
    action,
    slots === 1 && action !== ''
      ? ''
      : slots === 1
        ? buildSheetCopy('oneSlot')
        : buildSheetCopy('slotCount', { count: slots })
  ]
    .filter(Boolean)
    .join(' · ')

export const actionWord = (type: string | undefined): string =>
  type === 'DownTime' ? 'Downtime' : (type ?? '')

/**
 * An item that gives actions of its own (a riveting gun's Patch and repairs)
 * names each on paper, a line each: "Patch · Turn action · Close Range · 2 AP".
 * Any other says its one line (`gearLine`).
 */
export function gearLines(
  entity: (RefMetaEntity & { name: string }) | null | undefined,
  action: string,
  slots: number
): ReactNode {
  const given = entity
    ? (SalvageUnionReference.resolveActions(entity) ?? []).filter(
        each => !each.hidden && each.name !== entity.name
      )
    : []
  if (!entity || given.length === 0) return gearLine(action, slots)
  return (
    <>
      {given.map(each => {
        const model = toEntityModel(each)
        const words = [...factParts(model).map(part => part.text), model.cost].filter(Boolean)
        return (
          <span key={each.id ?? each.name} className="su-gear-line">
            <b>{each.name.replace(` (${entity.name})`, '')}</b>
            {words.map(word => ` · ${word}`).join('')}
          </span>
        )
      })}
      {slots !== 1 && <span className="su-gear-line">{gearLine('', slots)}</span>}
    </>
  )
}
