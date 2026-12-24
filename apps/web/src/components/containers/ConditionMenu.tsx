/**
 * ConditionMenu — an item's condition as a control (rule C8): a bordered button
 * naming the condition it is in, whose menu sets any other in one press.
 * Damaged and Destroyed keep their badge's solid colour, so what is broken
 * still reads across the sheet; Intact is outlined, the look of something to
 * press. The new condition is said once its write lands.
 */

import { Menu } from '@base-ui/react/menu'
import type { ItemCondition } from 'game-domain/schemas/itemCondition'
import { Check, ChevronDown } from 'lucide-react'
import type { CSSProperties } from 'react'
import { useEffect, useRef, useState } from 'react'
import { CONDITION_LABELS } from 'salvageunion-reference'
import { borderWidth, iconSize, layer, space } from '../../design/tokens'
import { cn } from '../../lib/cn'
import { atomsCopy } from '../../messages/components-atoms'
import { FOCUS_RING } from '../atoms/interaction'
import { ITEM_LABEL } from '../atoms/menuLook'
import { POPUP_SURFACE } from '../atoms/popupSurface'
import { useOverlayRoot } from './dialogContext'

const EVERY: readonly ItemCondition[] = ['intact', 'damaged', 'destroyed']

const POSITIONER = { zIndex: layer.menu } satisfies CSSProperties

const POPUP = {
  ...POPUP_SURFACE.paper,
  borderWidth: borderWidth.pill,
  boxSizing: 'border-box',
  minWidth: '9rem',
  outline: 'none',
  padding: `${space[4]} 0`
} satisfies CSSProperties

const ITEM = {
  alignItems: 'center',
  gap: space[8],
  justifyContent: 'space-between',
  padding: `${space[8]} ${space[14]}`,
  userSelect: 'none'
} satisfies CSSProperties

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
  const overlayRoot = useOverlayRoot()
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
      <Menu.Root>
        <Menu.Trigger
          className={cn('su-condition', FOCUS_RING)}
          data-condition={condition}
          aria-label={said}
          // A row or card under it has a press of its own.
          onClick={event => event.stopPropagation()}
        >
          {CONDITION_LABELS[condition]}
          <ChevronDown aria-hidden="true" size={iconSize.mini} />
        </Menu.Trigger>
        <Menu.Portal container={overlayRoot}>
          <Menu.Positioner
            side="bottom"
            align="start"
            sideOffset={4}
            positionMethod={overlayRoot ? 'fixed' : 'absolute'}
            style={POSITIONER}
          >
            <Menu.Popup style={POPUP}>
              <Menu.RadioGroup
                value={condition}
                onValueChange={(next: ItemCondition) => {
                  if (next === condition) return
                  awaitingWrite.current = true
                  onSet(next)
                }}
              >
                {conditions.map(each => (
                  <Menu.RadioItem
                    key={each}
                    value={each}
                    closeOnClick
                    label={CONDITION_LABELS[each]}
                    className="su-header-menu-item"
                    style={ITEM}
                    onClick={event => event.stopPropagation()}
                  >
                    <span style={ITEM_LABEL}>{CONDITION_LABELS[each]}</span>
                    <Menu.RadioItemIndicator>
                      <Check aria-hidden="true" size={iconSize.compact} />
                    </Menu.RadioItemIndicator>
                  </Menu.RadioItem>
                ))}
              </Menu.RadioGroup>
            </Menu.Popup>
          </Menu.Positioner>
        </Menu.Portal>
      </Menu.Root>
      <span role="status" aria-live="polite" className="su-sr-only">
        {announcement}
      </span>
    </>
  )
}
