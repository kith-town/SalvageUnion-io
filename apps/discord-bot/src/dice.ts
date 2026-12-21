/**
 * The bot's dice — Randsum, and nothing else.
 *
 * A roll on a named Salvage Union table (an indexable roll table in our
 * workspace data) comes from @randsum/games/salvageunion's `roll`, handed our
 * own tables; every other table gets @randsum/roller's d20. Which is which is
 * salvageunion-reference's `d20ForTable`, the one the web apps use too. Only
 * the total crosses back: `rollOnTable` resolves the row against the workspace
 * data with it, so the reply's text is always ours.
 */

import { roll as rollOnNamedTable } from '@randsum/games/salvageunion'
import { roll } from '@randsum/roller'
import { d20ForTable, SalvageUnionReference } from 'salvageunion-reference'

/** One d20, rolled by @randsum/roller. */
export function rollD20(): number {
  return roll({ sides: 20 }).total
}

/**
 * The d20 for a roll on `tableName` (matched as `/su roll` matches a typed
 * name, ignoring case): RANDSUM's roll on our tables for a named table,
 * `rollD20` otherwise.
 *
 * The tables are read per call, not at module scope:
 * `SalvageUnionReference.RollTables` throws until `worker/index.ts`'s
 * top-level `preload('all')` has run.
 */
export async function dieForTable(tableName: string): Promise<() => number> {
  const tables = SalvageUnionReference.RollTables.all()
  const names = tables.filter(t => t.indexable === true).map(t => t.name)
  const rollTable = (name: string) => rollOnNamedTable({ tableName: name, tables })
  return d20ForTable(tableName, { names, rollTable, rollD20 })
}
