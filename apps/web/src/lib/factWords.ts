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

/** An attack's Damage where it leads its card: "Damage 3 HP". */
export const damageLed = (damage: string): string => factCopy('damageLed', { damage })

/** An attack's Damage as a sentence says it: "4 SP damage". */
export const damageWords = (damage: string): string => factCopy('damageNamed', { damage })
