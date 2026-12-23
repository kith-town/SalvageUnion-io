import {
  PILOT_BASE_AP,
  PILOT_BASE_HP,
  PILOT_BASE_INVENTORY_SLOTS
} from 'salvageunion-reference/rules'
import { Stat } from '../../components/index'
import { pilotCopy } from '../../messages/build-pilot'

/**
 * A new pilot's numbers (Pilot Bay p.18): 10 HP, 5 AP and 6 Inventory Slots,
 * fixed by the rules, so there is nothing to choose. The Inventory counts the
 * slots the picks so far fill, as the sheet counts what is carried.
 */
export function PilotStats({ inventoryUsed }: { inventoryUsed: number }) {
  return (
    <>
      <Stat label={pilotCopy('hp')} value={PILOT_BASE_HP} />
      <Stat label={pilotCopy('ap')} value={PILOT_BASE_AP} />
      <Stat label={pilotCopy('inv')} value={inventoryUsed} max={PILOT_BASE_INVENTORY_SLOTS} />
    </>
  )
}
