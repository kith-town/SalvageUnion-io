/**
 * The Change Log's words for a pilot's fields that hold a record rather than a
 * value: Injuries by their lines, and the once-a-Downtime marks by what was
 * used. Every other field is `changeLog.model.ts`'s.
 */

import type { Injury } from '../../lib/rules/injuries'
import { injuryLine } from '../../lib/rules/injuries'
import { buildSheetCopy } from '../../messages/build-sheet'

const isInjury = (value: unknown): value is Injury =>
  typeof value === 'object' && value !== null && 'severity' in value && 'note' in value

/** A logged injury list by its lines ("Major Injury: broken arm"), or the value as it is. */
export function injuriesNamed(value: unknown): unknown {
  return Array.isArray(value) && value.every(isInjury) ? value.map(injuryLine) : value
}

const TRAITS = {
  motto: buildSheetCopy('motto'),
  keepsake: buildSheetCopy('keepsake'),
  background: buildSheetCopy('background')
}

/** What changed among the Motto, Keepsake and Background marks: "Used Motto". */
export function usedMarksText(before: unknown, after: unknown): string {
  const marks = (value: unknown) => (value ?? {}) as Partial<Record<keyof typeof TRAITS, boolean>>
  const changed = (to: boolean) =>
    (Object.keys(TRAITS) as (keyof typeof TRAITS)[])
      .filter(key => (marks(before)[key] ?? false) !== to && (marks(after)[key] ?? false) === to)
      .map(key => TRAITS[key])
      .join(', ')
  const used = changed(true)
  const ready = changed(false)
  return (
    [
      used && buildSheetCopy('logUsed', { names: used }),
      ready && buildSheetCopy('logReady', { names: ready })
    ]
      .filter(Boolean)
      .join(' · ') || buildSheetCopy('logMarks')
  )
}
