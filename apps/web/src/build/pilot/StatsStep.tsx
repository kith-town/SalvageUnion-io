import type { CSSProperties } from 'react'
import {
  PILOT_BASE_AP,
  PILOT_BASE_HP,
  PILOT_BASE_INVENTORY_SLOTS
} from 'salvageunion-reference/rules'
import { Stat, tokens } from '../../components/index'
import { pilotCopy } from '../../messages/build-pilot'

/** The three stat lozenges, wrapping on a narrow column. */
const STAT_ROW = {
  display: 'flex',
  flexWrap: 'wrap',
  gap: tokens.space[16],
  marginBottom: tokens.space[20]
} satisfies CSSProperties

/**
 * Your Stats (Pilot Bay p.18), display-only, leading the wizard's first step.
 * Every pilot starts with 10 HP, 5 AP, and 6 Inventory Slots; the values are
 * fixed by the rules, so there is nothing to choose and no step. Renders the
 * sheets' StatBlock lozenges so the wizard previews exactly what the live
 * sheet will show: HP and AP full, the Inventory at the slots the picks so
 * far fill (`inventoryUsed`), as the sheet counts what is carried.
 */
export function StatsStep({ inventoryUsed = 0 }: { inventoryUsed?: number }) {
  return (
    <div style={STAT_ROW}>
      <Stat label={pilotCopy('hp')} value={PILOT_BASE_HP} max={PILOT_BASE_HP} />
      <Stat label={pilotCopy('ap')} value={PILOT_BASE_AP} max={PILOT_BASE_AP} />
      <Stat label={pilotCopy('inv')} value={inventoryUsed} max={PILOT_BASE_INVENTORY_SLOTS} />
    </div>
  )
}
