/**
 * One edit made again on the record as it is now: `reverseChange` the other
 * way round. A list or a keyed record takes only what the edit moved, so what
 * another screen changed beside it stays; any other field takes the edit's
 * value. What the record already shows is not made twice.
 */

import type { Keyed, LogField } from './changeLog.model'
import { keyed, putBackInPlace, without, withoutAt } from './changeLog.model'
import { idOf, list, same } from './logValues.model'

/** Records that are one value: half of one photo and half of another is neither. */
export const WHOLE: ReadonlySet<string> = new Set(['photo', 'templateRef'])

function remakeList(
  was: readonly unknown[],
  became: readonly unknown[],
  now: readonly unknown[]
): unknown[] {
  const find = (items: readonly unknown[], id: string) => items.find(item => idOf(item) === id)
  // A thing on both sides of the edit takes what the edit changed in it.
  const result = now.map(item => {
    const id = idOf(item)
    const old = id === undefined ? undefined : find(was, id)
    const made = id === undefined ? undefined : find(became, id)
    return old === undefined || made === undefined ? item : remake(old, made, item)
  })
  const surplus = without(now, became)
  for (const item of without(was, became)) {
    const id = idOf(item)
    if (id !== undefined) {
      const at = result.findIndex(other => idOf(other) === id)
      if (at !== -1 && find(became, id) === undefined) result.splice(at, 1)
      continue
    }
    const extra = surplus.findIndex(other => same(other, item))
    if (extra === -1) continue
    surplus.splice(extra, 1)
    result.splice(
      result.findIndex(other => same(other, item)),
      1
    )
  }
  const wanting = new Set(withoutAt(became, now).map(({ at }) => at))
  const added = withoutAt(became, was).filter(({ item, at }) => {
    const id = idOf(item)
    return id === undefined
      ? wanting.has(at)
      : find(was, id) === undefined && find(now, id) === undefined
  })
  return putBackInPlace(result, became, added)
}

function remakeKeyed(was: Keyed, became: Keyed, now: Keyed): Keyed {
  const result = { ...now }
  for (const key of new Set([...Object.keys(was), ...Object.keys(became)])) {
    const value = remake(was[key], became[key], now[key])
    if (value === undefined) delete result[key]
    else result[key] = value
  }
  return result
}

/** `now` with the move from `was` to `became` made on it. */
function remake(was: unknown, became: unknown, now: unknown): unknown {
  if (same(was, became)) return now
  if (same(now, was)) return became
  const gone = became === undefined || became === null
  const [oldList, newList, nowList] = [list(was), list(became), list(now)]
  if ((Array.isArray(was) || Array.isArray(became)) && oldList && newList && nowList) {
    const made = remakeList(oldList, newList, nowList)
    return gone && made.length === 0 ? undefined : made
  }
  const [oldKeyed, newKeyed, nowKeyed] = [keyed(was), keyed(became), keyed(now)]
  const maps = [was, became].some(side => side !== null && typeof side === 'object')
  if (maps && oldKeyed && newKeyed && nowKeyed) {
    const made = remakeKeyed(oldKeyed, newKeyed, nowKeyed)
    return gone && Object.keys(made).length === 0 ? undefined : made
  }
  return became
}

/** The patch that makes the edit's `fields` again on the record as it is now (undefined: absent). */
export function remakeChange(
  fields: readonly LogField[],
  now: Readonly<Record<string, unknown>>
): Record<string, unknown> {
  return Object.fromEntries(
    fields.map(({ field, before, after }) => [
      field,
      WHOLE.has(field) ? after : remake(before, after, now[field])
    ])
  )
}
