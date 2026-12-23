/** The line under a pilot's item: what it takes to use, its slots, its way into the sheet's Roll. */

import type { ReactNode } from 'react'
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

/** A gear line with its way into the sheet's Roll at its end. */
export const underLine = (line: string, act: ReactNode): ReactNode =>
  act ? (
    <span className="su-mast__under">
      {line}
      {act}
    </span>
  ) : (
    line
  )

export const actionWord = (type: string | undefined): string =>
  type === 'DownTime' ? 'Downtime' : (type ?? '')
