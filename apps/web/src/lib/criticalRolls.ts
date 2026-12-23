/**
 * Which Down units this browser saw make their Critical roll (Critical Damage,
 * Critical Injury), and when, until they rise: Play's strip asks for a roll
 * still owed as it opens (`owedCriticalNotice`), and a unit healed on its sheet
 * is owed a fresh one when it next falls.
 */

import { useEffect } from 'react'
import { localStore } from './safeLocalStorage'

const ROLLED = 'su:play:critical-rolled'

/** The marks of this visit alone, where the store is full or blocked. */
let unsaved: [string, number][] | null = null

function kept(): [string, number][] {
  if (unsaved !== null) return unsaved
  try {
    const read: unknown = JSON.parse(localStore()?.getItem(ROLLED) ?? '{}')
    if (typeof read !== 'object' || read === null) return []
    return Object.entries(read).filter((e): e is [string, number] => typeof e[1] === 'number')
  } catch {
    return []
  }
}

function keep(marks: [string, number][]): void {
  const store = localStore()
  try {
    store?.setItem(ROLLED, JSON.stringify(Object.fromEntries(marks.slice(-40))))
    unsaved = store ? null : marks
  } catch {
    unsaved = marks
  }
}

/** When this browser saw the unit's roll made; null where it did not. */
export function criticalRolledAt(unitId: string): number | null {
  return kept().find(([id]) => id === unitId)?.[1] ?? null
}

/** `fell` is when it fell, by whichever clock: a slower one here never puts the roll before it. */
export function markCriticalRolled(unitId: string, fell = 0): void {
  keep([...kept().filter(([id]) => id !== unitId), [unitId, Math.max(Date.now(), fell)]])
}

const watchers = new Set<(unitId: string) => void>()

/** Hear a unit's roll forgotten: Play lets go of the result it keeps on the unit's card. */
export function onCriticalForgotten(watcher: (unitId: string) => void): void {
  watchers.add(watcher)
}

export function forgetCriticalRolled(unitId: string): void {
  for (const watch of watchers) watch(unitId)
  const marks = kept()
  if (marks.some(([id]) => id === unitId)) keep(marks.filter(([id]) => id !== unitId))
}

export function clearCriticalRolls(): void {
  unsaved = null
  localStore()?.removeItem(ROLLED)
}

/** On a sheet: a unit standing above 0 has no roll behind it. */
export function useRisenForgets(unitId: string, current: number | null | undefined): void {
  const down = current === 0
  useEffect(() => {
    if (!down) forgetCriticalRolled(unitId)
  }, [unitId, down])
}
