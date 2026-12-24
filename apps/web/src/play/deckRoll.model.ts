/**
 * A sheet's action roll and how it reads: the Core Mechanic's band, or the row
 * of the action's own table where it has one (`ownRollTable`).
 */

import type { SeatResolving } from 'game-domain/schemas/seat'
import type { CoreRollResult, Roll } from 'salvageunion-reference/rules'
import { CORE_ROLL_BANDS, coreRollBandLabel, performCoreRoll } from 'salvageunion-reference/rules'
import type { rollForTable } from '../components/index'
import { coreMechanicRowText, isDestructiveOutcome, tableRow } from '../lib/rules/actionPatches'
import { playCopy } from '../messages/play'
import { playActionsCopy } from '../messages/play-actions'
import { CORE_MECHANIC_TABLE } from './tables.model'

/** The die as the seat keeps it: its Core Mechanic band, and the action's own table where it has one. */
function seatRoll(dice: Roll, ownTable: string | null): NonNullable<SeatResolving['roll']> {
  const result = performCoreRoll(dice)
  return ownTable === null ? result : { ...result, table: ownTable }
}

/** The dice for a roll on a table, by its name. */
type DeckRoll = (tableName: string) => ReturnType<typeof rollForTable>

/** The action's die, on its own table or the Core Mechanic, read when the returned function is called. */
export async function actionDie(
  rollFor: DeckRoll,
  ownTable: string | null
): Promise<() => NonNullable<SeatResolving['roll']>> {
  const dice = await rollFor(ownTable ?? CORE_MECHANIC_TABLE)
  return () => seatRoll(dice, ownTable)
}

/** The roll as Resolve draws it, and the line a finished row says of it. */
export function deckRollView(roll: CoreRollResult, ownTable: string | null) {
  const row = ownTable === null ? null : tableRow(ownTable, roll.roll)
  const band = coreRollBandLabel(roll.band)
  return {
    says:
      row !== null && row.label === undefined
        ? playActionsCopy('rolledOwnSays', { roll: roll.roll })
        : playCopy('rolledSays', { roll: roll.roll, band: row?.label ?? band }),
    view: {
      roll: roll.roll,
      band: roll.band,
      bandRange: CORE_ROLL_BANDS[roll.band].range,
      bandLabel: row === null ? band : (row.label ?? ''),
      bandSummary: row === null ? coreMechanicRowText(roll.roll) : row.value,
      // An own table's rows are the table's to play, whatever the die: never a Cascade Failure.
      destructive: ownTable === null && isDestructiveOutcome(roll.band)
    }
  }
}
