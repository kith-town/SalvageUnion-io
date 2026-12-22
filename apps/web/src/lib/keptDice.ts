/**
 * The dice of a roll whose outcome has not been saved, by what it was rolled
 * for: the table saw them, so the next press sends the same ones and never
 * rolls a better result.
 */

import type { Roll } from 'salvageunion-reference/rules'
import { rollDie } from './dice'

const unsaved = new Map<string, number[]>()

/** The roll for `key`: the dice kept for it, or `ask`'s where there are none. */
export async function keptRoll(key: string, ask: () => Promise<Roll>): Promise<Roll> {
  const kept = unsaved.get(key)
  const dice: number[] = kept ?? []
  // A resend needs a new die only for a pick the first press had nothing to make.
  const die = kept ? rollDie : await ask()
  let read = 0
  return sides => {
    const value = dice[read] ?? die(sides)
    dice[read] = value
    read += 1
    unsaved.set(key, dice)
    // A kept Bay pick stays on the crawler, should it have fewer Bays by now.
    return ((value - 1) % sides) + 1
  }
}

/** The Deterioration a crawler's sheet rolls: settled in Play too, those dice go. */
export const sheetDeterioration = (crawlerId: string): string => `${crawlerId}:deterioration`

/** What was rolled for `key` is saved, or owed no more: the next is a new roll. */
export function letDiceGo(key: string): void {
  unsaved.delete(key)
}
