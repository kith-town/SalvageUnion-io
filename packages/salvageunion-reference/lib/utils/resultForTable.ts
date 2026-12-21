import type { RefObjectTable, RefObjectTableContent } from '../schemas/index'

/**
 * Column range keys for columns-type tables
 */
const COLUMN_RANGE_KEYS = ['1-4', '5-8', '9-12', '13-16', '17-20'] as const

/**
 * The multi-column (two-roll) member of the table union
 */
type ColumnsTable = Extract<RefObjectTable, { type: 'columns' }>

/**
 * Entry keys ('1'–'20') within a single column of a columns-type table
 */
type ColumnEntryKey = keyof ColumnsTable[(typeof COLUMN_RANGE_KEYS)[number]]

/**
 * Checks whether a string is a valid column entry key ('1' through '20')
 */
function isColumnEntryKey(key: string): key is ColumnEntryKey {
  const n = Number(key)
  return Number.isInteger(n) && n >= 1 && n <= 20 && key === String(n)
}

/**
 * Result type for columns table roll resolution (two d20 rolls)
 */
export type ColumnsTableRollResult = {
  success: boolean
  columnKey: string
  entryKey: string
  result: RefObjectTableContent
}

/**
 * Checks whether a table is a columns-type table (multi-column, two-roll)
 */
export function isColumnsTable(table: RefObjectTable | undefined): table is ColumnsTable {
  if (!table) return false
  return table.type === 'columns'
}

/**
 * Resolves two d20 rolls against a columns-type table
 *
 * @param table - The roll table data
 * @param columnRoll - First d20 roll to select a column (1-20)
 * @param entryRoll - Second d20 roll to select an entry within the column (1-20)
 * @returns Object with success flag, column key, entry key, and result
 */
export function resultForColumnsTable(
  table: RefObjectTable | undefined,
  columnRoll: number,
  entryRoll: number
): ColumnsTableRollResult {
  const fail = (message: string): ColumnsTableRollResult => ({
    success: false,
    columnKey: '',
    entryKey: '',
    result: { value: message }
  })

  if (!table) return fail('Table data is undefined')
  if (!isColumnsTable(table)) return fail('Table is not a columns-type table')
  if (columnRoll < 1 || columnRoll > 20)
    return fail(`Column roll must be between 1 and 20, got ${columnRoll}`)
  if (entryRoll < 1 || entryRoll > 20)
    return fail(`Entry roll must be between 1 and 20, got ${entryRoll}`)

  // Find which column the columnRoll falls in
  let columnKey: (typeof COLUMN_RANGE_KEYS)[number] | undefined
  for (const rangeKey of COLUMN_RANGE_KEYS) {
    if (rollInRange(columnRoll, rangeKey)) {
      columnKey = rangeKey
      break
    }
  }

  if (!columnKey) return fail(`No column found for roll ${columnRoll}`)

  const column = table[columnKey]
  if (!column) return fail(`Column ${columnKey} not found in table`)

  const entryKey = entryRoll.toString()
  if (!isColumnEntryKey(entryKey)) return fail(`Entry ${entryKey} not found in column ${columnKey}`)
  const entry = column[entryKey]
  if (!entry) return fail(`Entry ${entryKey} not found in column ${columnKey}`)

  return {
    success: true,
    columnKey,
    entryKey,
    result: entry
  }
}

/**
 * Result type for table roll resolution
 */
export type TableRollResult = {
  success: boolean
  result: RefObjectTableContent
  key: string
}

/**
 * Resolves a d20 roll against a table to get the result
 *
 * @param table - The roll table data (RefRollTable['table'] | RefSystem['table'] | undefined)
 * @param roll - The d20 roll result (1-20)
 * @returns Object with success flag and result object containing optional label and required value
 *
 * @example
 * const rollTable = SalvageUnionReference.RollTables.findByName('Core Mechanic');
 * const result = resultForTable(rollTable?.table, 15);
 * if (result.success) {
 *   console.log(result.result.value); // "You have achieved your goal..."
 *   console.log(result.result.label); // "Success" (if present)
 * }
 */
export function resultForTable(table: RefObjectTable | undefined, roll: number): TableRollResult {
  if (!table) {
    return {
      success: false,
      result: { value: 'Table data is undefined' },
      key: ''
    }
  }

  if (roll < 1 || roll > 20) {
    return {
      success: false,
      result: { value: `Roll must be between 1 and 20, got ${roll}` },
      key: ''
    }
  }

  const tableData: Record<string, unknown> = table
  const numericKeys = Object.keys(tableData).filter(k => /^\d+(-\d+)?$/.test(k))

  // Detect if this is a flat table (has all 20 individual keys)
  if (numericKeys.length === 20 && numericKeys.every(k => !k.includes('-'))) {
    const key = roll.toString()
    const result = tableData[key]
    const formattedResult = formatTableContent(result)
    if (formattedResult) {
      return {
        success: true,
        result: formattedResult,
        key
      }
    }
    return {
      success: false,
      result: { value: `No result found for roll ${roll} in flat table` },
      key: ''
    }
  }

  return findRangeResult(tableData, roll)
}

/**
 * Whether `roll` (1–20) misses every row of a well-formed flat table: the table
 * has rows, and none of their keys covers the roll. A `dramatic` table prints
 * only its 20, so every other roll has no effect. A malformed table (no rows,
 * unreadable content), a columns table or an impossible roll is not a miss: it
 * is a fault.
 */
export function isNoEffectRoll(table: RefObjectTable | undefined, roll: number): boolean {
  if (!table || isColumnsTable(table)) return false
  if (!Number.isInteger(roll) || roll < 1 || roll > 20) return false
  const keys = Object.keys(table).filter(k => /^\d+(-\d+)?$/.test(k))
  return keys.length > 0 && !keys.some(key => rollInRange(roll, key))
}

/**
 * Formats table content to the new format: { label?: string, value: string }
 * Handles both old string format and new tableContent object format
 */
function formatTableContent(content: unknown): { label?: string; value: string } | null {
  if (!content) return null

  // Handle new tableContent format: { label?: string, value: string }
  if (typeof content === 'object' && content !== null && 'value' in content) {
    if (typeof content.value === 'string') {
      return {
        label: 'label' in content && typeof content.label === 'string' ? content.label : undefined,
        value: content.value
      }
    }
  }

  // Handle old string format: "Label: Description" or just "Description"
  if (typeof content === 'string') {
    const parts = content.split(':')
    const labelPart = parts[0]?.trim()
    const valuePart = parts.slice(1).join(':').trim()

    // If there's a label part and it's different from the value, include it
    if (labelPart && labelPart !== valuePart && valuePart) {
      return {
        label: labelPart,
        value: valuePart
      }
    }

    // Otherwise, just return the string as the value
    return {
      value: content
    }
  }

  return null
}

/**
 * Finds the result for a given roll in a range-based table
 * Automatically detects the range structure from available keys
 */
function findRangeResult(rollTable: Record<string, unknown>, roll: number): TableRollResult {
  const exactKey = roll.toString()
  const exactResult = rollTable[exactKey]
  const formattedExactResult = formatTableContent(exactResult)
  if (formattedExactResult) {
    return {
      success: true,
      result: formattedExactResult,
      key: exactKey
    }
  }

  // Get all numeric range keys (e.g., "2-5", "11-19")
  // Filter out "type" key
  const rangeKeys = Object.keys(rollTable).filter(k => k.includes('-') && k !== 'type')

  for (const rangeKey of rangeKeys) {
    if (rollInRange(roll, rangeKey)) {
      const result = rollTable[rangeKey]
      const formattedResult = formatTableContent(result)
      if (formattedResult) {
        return {
          success: true,
          result: formattedResult,
          key: rangeKey
        }
      }
    }
  }

  return {
    success: false,
    result: { value: `No result found for roll ${roll}` },
    key: ''
  }
}

/**
 * Checks if a roll falls within a range string
 * Handles formats like "1", "2-5", "11-19", etc.
 */
function rollInRange(roll: number, range: string): boolean {
  // Single value
  if (!range.includes('-')) {
    return roll === parseInt(range, 10)
  }

  // Range format "X-Y"
  const parts = range.split('-')
  const minStr = parts[0]
  const maxStr = parts[1]
  if (!minStr || !maxStr) return false
  const min = parseInt(minStr, 10)
  const max = parseInt(maxStr, 10)

  return roll >= min && roll <= max
}
