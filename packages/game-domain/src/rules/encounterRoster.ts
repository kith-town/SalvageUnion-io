/**
 * An encounter table's roster (the Workshop Manual's region tables, p.270):
 * each rolled row lists the opposition it fields, one line as printed
 * ("2 × Contour Pattern Drop Bear"). This reads a line into what it names, so
 * a row can be fielded in one press.
 *
 * Pure apart from the reference lookups. A line that names nothing in the
 * Opposition's schemas (a "Radiation Storm") resolves to null and stays words.
 */

import type { RefEntity, RefObjectAnyPattern } from 'salvageunion-reference'
import type { ENCOUNTER_REF_SCHEMAS } from '../schemas/encounterNpc'

type EncounterRefSchema = (typeof ENCOUNTER_REF_SCHEMAS)[number]

/** How many a line fields: a number, or a d20 to roll ("d20 × Wasteland Artl"). */
type RosterCount = number | 'd20'

/** One roster line, read. */
export type RosterLine = {
  /** The line as printed. */
  text: string
  count: RosterCount
  /** What it names, or null when nothing in the Opposition's schemas matches. */
  draw: { schema: EncounterRefSchema; entity: RefEntity; pattern?: RefObjectAnyPattern } | null
}
