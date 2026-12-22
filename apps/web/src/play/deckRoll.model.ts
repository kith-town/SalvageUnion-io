/**
 * A deck roll as the seat keeps it and as Resolve says it: the Core Mechanic's
 * band, or the row of the action's own table where it has one (`ownRollTable`).
 */

import type { SeatResolving } from 'game-domain/schemas/seat'
import type { CoreRollResult, Roll } from 'salvageunion-reference/rules'
import { CORE_ROLL_BANDS, coreRollBandLabel, performCoreRoll } from 'salvageunion-reference/rules'
import { coreMechanicRowText, isDestructiveOutcome, tableRow } from '../lib/rules/actionPatches'
import { playCopy } from '../messages/play'
import { playActionsCopy } from '../messages/play-actions'
import type { DeckRoll } from './actionsDeck.model'
import { CORE_MECHANIC_TABLE } from './tables.model'

/** The die as the seat keeps it: its Core Mechanic band, and the action's own table where it has one. */
function seatRoll(dice: Roll, ownTable: string | null): NonNullable<SeatResolving['roll']> {
  const result = performCoreRoll(dice)
  return ownTable === null ? result : { ...result, table: ownTable }
}

/** What a die came to, short: the Core Mechanic's band, or the own table's row by its label where it prints one. */
export function rollCameTo(roll: NonNullable<SeatResolving['roll']>): string | undefined {
  return roll.table === undefined
    ? coreRollBandLabel(roll.band)
    : tableRow(roll.table, roll.roll).label
}

/** What an own table's roll reports to the Feed and the Game's log: its row's label, else its words. */
function ownRowOutcome(ownTable: string, die: number): string | undefined {
  const row = tableRow(ownTable, die)
  return row.label ?? (row.value || undefined)
}

/**
 * The action's die, on its own table or the Core Mechanic, read when the
 * returned function is called: an own table's row goes to the Feed with it.
 */
export async function actionDie(
  rollFor: DeckRoll,
  ownTable: string | null
): Promise<() => NonNullable<SeatResolving['roll']>> {
  let row: string | undefined
  const dice = await (ownTable === null
    ? rollFor(CORE_MECHANIC_TABLE)
    : rollFor(ownTable, { outcome: () => row }))
  return () => {
    const result = seatRoll(dice, ownTable)
    if (ownTable !== null) row = ownRowOutcome(ownTable, result.roll)
    return result
  }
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
