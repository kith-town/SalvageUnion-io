/**
 * ConditionMenu — an item's condition as a control (rule C8): a bordered button
 * naming the condition it is in, whose menu sets any other in one press.
 * Damaged and Destroyed keep their badge's solid colour, so what is broken
 * still reads across the sheet; Intact is outlined, the look of something to
 * press. The new condition is said once its write lands.
 */

import type { ItemCondition } from 'game-domain/schemas/itemCondition'
import { ChevronDown } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { CONDITION_LABELS } from 'salvageunion-reference'
import { iconSize } from '../../design/tokens'
import { cn } from '../../lib/cn'
import { atomsCopy } from '../../messages/components-atoms'
import { FOCUS_RING } from '../atoms/interaction'
import { MenuRadioRow, MenuTrigger } from '../atoms/MenuParts'
import { KitMenu } from './KitMenu'

const EVERY: readonly ItemCondition[] = ['intact', 'damaged', 'destroyed']

export function ConditionMenu({
  name,
  condition,
  conditions = EVERY,
  onSet
}: {
  /** The item, for the button's accessible name. */
  name: string
  condition: ItemCondition
  /** The conditions it can be in, where that is not all three (a bay is never Destroyed). */
  conditions?: readonly ItemCondition[]
  onSet: (next: ItemCondition) => void
}) {
  const said = atomsCopy('statusOf', { subject: name, label: CONDITION_LABELS[condition] })
  // Set on a pick, consumed by the change it makes: one made elsewhere (another
  // device, a rule) is not announced as this control's.
  const awaitingWrite = useRef(false)
  const [announcement, setAnnouncement] = useState('')
  useEffect(() => {
    if (!awaitingWrite.current) return
    awaitingWrite.current = false
    setAnnouncement(said)
  }, [said])

  return (
    <>
      <KitMenu
        label={said}
        choices
        align="start"
        offset={4}
        trigger={
          <MenuTrigger
            label={said}
            className={cn('su-condition', FOCUS_RING)}
            data-condition={condition}
            // A row or card under it has a press of its own.
            onClick={event => event.stopPropagation()}
          >
            {CONDITION_LABELS[condition]}
            <ChevronDown aria-hidden="true" size={iconSize.mini} />
          </MenuTrigger>
        }
      >
        {conditions.map(each => (
          <MenuRadioRow
            key={each}
            checked={each === condition}
            onSelect={() => {
              if (each === condition) return
              awaitingWrite.current = true
              onSet(each)
            }}
          >
            {CONDITION_LABELS[each]}
          </MenuRadioRow>
        ))}
      </KitMenu>
      <span role="status" aria-live="polite" className="su-sr-only">
        {announcement}
      </span>
    </>
  )
}
