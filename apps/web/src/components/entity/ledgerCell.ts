import type { ReactNode } from 'react'

/** A Ledger cell with nothing to say draws `—` (L5); a `0` is a value. */
export const isEmpty = (cell: ReactNode) =>
  cell === '' || cell === null || cell === undefined || cell === false

/** `[[Trait]]` markup in rules text (the dataset's own). */
export const MARKUP = /\[\[([^\]]+)\]\]/g

/**
 * A cell's words; rules text's `[[Trait]]` reads as its word, never as markup.
 * A quiet line, cut to its one line, holds no links but its names' Peeks (an
 * index's abilities and traits, `IndexLedger`); a Page's loadout line links
 * its parts (L4).
 */
export function cellBody(cell: ReactNode): ReactNode {
  return typeof cell === 'string' ? cell.replace(MARKUP, '$1') : cell
}

/**
 * A figure column's widest value in characters, where its values differ in
 * length: its figures then end on one line, so units stand under units, in a
 * box centred under the stamp. Undefined where every value is as long.
 */
function figureWidth(cells: readonly ReactNode[]): number | undefined {
  const lengths = cells.filter(cell => !isEmpty(cell)).map(cell => String(cell).length)
  if (cells.some(cell => !isEmpty(cell) && !['string', 'number'].includes(typeof cell))) return
  const longest = Math.max(0, ...lengths)
  return lengths.some(length => length < longest) ? longest : undefined
}

/** Each figure column's width (`figureWidth`) over all its rows; a column of words has none. */
export function figureWidths(
  columns: readonly { kind?: string }[],
  rows: readonly { cells: readonly ReactNode[] }[]
): (number | undefined)[] {
  return columns.map((column, cell) =>
    (column.kind ?? 'figure') === 'figure'
      ? figureWidth(rows.map(row => row.cells[cell]))
      : undefined
  )
}

/** The indices of the columns some row fills: a list drops a column no row fills (L5). */
export function filledColumns(
  columns: readonly unknown[],
  rows: readonly { cells: readonly ReactNode[] }[]
): number[] {
  const all = columns.map((_, index) => index)
  if (rows.length === 0) return all
  return all.filter(index => rows.some(row => !isEmpty(row.cells[index])))
}
