import { factCopy } from '../messages/components-entity'

/**
 * A range as a sentence says it, "Close Range" (Jrvs), never "Range Close":
 * the one place it is worded. Takes the data's bands or a cell's value
 * ("Close / Long"), which reads "Close or Long Range". A column head, a filter
 * or a label over a value still says "Range".
 */
export function rangeWords(range: string | readonly string[]): string {
  const bands = (typeof range === 'string' ? range.split(/[/,]/) : range).map(band => band.trim())
  const last = bands.at(-1) ?? ''
  const named =
    bands.length > 1 ? factCopy('rangeOr', { first: bands.slice(0, -1).join(', '), last }) : last
  return factCopy('rangeNamed', { range: named })
}

/** An attack's Damage, which leads its line: "Damage 3 HP". */
export const damageLed = (damage: string): string => factCopy('damageLed', { damage })

/** What joins the facts of an action's one line (E17). */
export const FACT_DOT = ' · '
