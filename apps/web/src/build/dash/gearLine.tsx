/** The line under a pilot's item: what it takes to use, its slots. */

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
