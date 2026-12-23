/**
 * The one dice source for the web apps: Randsum.
 *
 * - A roll on a **named** Salvage Union table (an indexable roll table in the
 *   workspace `salvageunion-reference` data) comes from
 *   @randsum/games/salvageunion's `roll`, handed our own tables. Only its total
 *   crosses back: callers resolve the row against the same data with that
 *   total, so the text shown is always ours (`dice.test.ts` proves RANDSUM's
 *   row is that row).
 * - Every other die — an entity-owned table, a Heat Check, a random Bay — is a
 *   plain die from @randsum/roller (`rollDie` / `rollD20`).
 *
 * There is no other source of randomness for a roll: no `Math.random`, no
 * hand-rolled crypto dice.
 */

import type { roll as rollOnNamedTable } from '@randsum/games/salvageunion'
import { roll } from '@randsum/roller'
import type { SalvageUnionReference as Reference, TableDice } from 'salvageunion-reference'
import { d20ForTable } from 'salvageunion-reference'
import type { Roll } from 'salvageunion-reference/rules'
import { diceInTheAir } from './rollSuspense'

/** One die of `sides` faces, from 1 to `sides`, rolled by @randsum/roller. */
export const rollDie: Roll = sides => roll({ sides }).total

/** One d20, rolled by @randsum/roller. */
export function rollD20(): number {
  return rollDie(20)
}

/** A d20 for one table: called once per roll on it. */
export type TableDie = () => number

let loading: Promise<TableDice> | undefined

/**
 * The named tables' dice over our own roll tables: their names (the indexable
 * ones, the core tables a player rolls by name) and RANDSUM's roll on them.
 */
export async function namedTableDice(RollTables: (typeof Reference)['RollTables']): Promise<{
  names: readonly string[]
  rollTable: (tableName: string) => ReturnType<typeof rollOnNamedTable>
}> {
  const { roll } = await import('@randsum/games/salvageunion')
  const tables = RollTables.all()
  return {
    names: Object.freeze(tables.filter(t => t.indexable === true).map(t => t.name)),
    rollTable: tableName => roll({ tableName, tables })
  }
}

/**
 * The dice a table rolls on: the named tables, loaded on first use, and
 * Randsum's plain d20.
 *
 * Dynamic on purpose: `SalvageUnionReference.RollTables` throws until
 * `roll-tables` is loaded, so it is read after that preload, and no page pays
 * for the tables or the game until someone rolls.
 */
function loadTableDice(): Promise<TableDice> {
  loading ??= import('salvageunion-reference')
    .then(async ({ SalvageUnionReference }) => {
      await SalvageUnionReference.preload(['roll-tables'])
      return namedTableDice(SalvageUnionReference.RollTables)
    })
    .then(named => ({ ...named, rollD20 }))
    .catch((error: unknown) => {
      // A failed chunk load must not poison every later roll.
      loading = undefined
      throw error
    })
  return loading
}

/**
 * The die for a roll on `tableName`: salvageunion-reference's `d20ForTable`
 * over these dice — `rollTable(tableName)` when it is a named Salvage Union
 * table, Randsum's plain d20 otherwise (a table an entity owns).
 *
 * It comes once the dice have been in the air for their moment (`diceInTheAir`).
 */
export async function dieForTable(tableName: string): Promise<TableDie> {
  return d20ForTable(tableName, await tableDiceLanded())
}

/** The table dice, once they have loaded and landed: for what waits on a roll another control makes. */
export async function tableDiceLanded(): Promise<TableDice> {
  const loaded = loadTableDice()
  const [dice] = await Promise.all([loaded, diceInTheAir(loaded)])
  return dice
}

/**
 * A rules `Roll` (salvageunion-reference/rules) for one action that rolls on
 * `tableName`: its d20s come from `dieForTable(tableName)`, any other die (a
 * random Bay) from `rollDie`.
 *
 * `plainD20s` leading d20s are not on the table and stay plain: a Heat Check's
 * own d20 comes before its Reactor Overload roll. Use one per action — the
 * count is spent as it rolls.
 */
export async function rollForTable(
  tableName: string,
  { plainD20s = 0 }: { plainD20s?: number } = {}
): Promise<Roll> {
  const d20 = await dieForTable(tableName)
  let plain = plainD20s
  return sides => {
    if (sides !== 20) return rollDie(sides)
    if (plain > 0) {
      plain -= 1
      return rollD20()
    }
    return d20()
  }
}
