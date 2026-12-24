/** The roll tables a sheet names, by their names in the reference data, and the search over all of them. */

/** The table every check rolls on. */
export const CORE_MECHANIC_TABLE = 'Core Mechanic'

/** The table a pilot at 0 HP rolls on. */
export const CRITICAL_INJURY_TABLE = 'Critical Injury'

/** How many tables a search lists at once. */
const FIND_LIMIT = 6

/**
 * The tables whose name holds `query` (case-insensitive), names that start
 * with it first, then A–Z, at most `FIND_LIMIT`. An empty query finds none.
 */
export function findTables(names: readonly string[], query: string): string[] {
  const q = query.trim().toLowerCase()
  if (q.length === 0) return []
  return names
    .filter(name => name.toLowerCase().includes(q))
    .sort((a, b) => {
      const starts = Number(b.toLowerCase().startsWith(q)) - Number(a.toLowerCase().startsWith(q))
      return starts !== 0 ? starts : a.localeCompare(b)
    })
    .slice(0, FIND_LIMIT)
}
