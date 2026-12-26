/**
 * What a refused offline edit would change on the sheet as it is now: the
 * patch Apply again writes, and its lines in the Change Log's own words.
 */

import { removalMadeAgain, sameCopies, slugOfCopy } from 'game-domain/itemCopies'
import type { Mech } from 'game-domain/schemas/mech'
import type { PartnerInstance } from 'game-domain/schemas/partner'
import { SalvageUnionReference } from 'salvageunion-reference'
import { resolveModuleRef, resolveSystemRef } from 'salvageunion-reference/rules'
import { resolveEquipment } from '../../lib/rules/pilotInventory'
import { buildAccountCopy } from '../../messages/build-account'
import { buildSheetCopy } from '../../messages/build-sheet'
import type { RefusedEdit } from '../../replica/outbox'
import type { UnitsState } from '../../replica/units'
import { entityLog } from '../../rooms/ops'
import { keyed, logChanges, logDefaults, without } from '../sheet/changeLog.model'
import { resolveSheetComposition } from '../sheet/composition.model'
import type { LogDefaults } from '../sheet/logLines.model'
import { fieldLabel, lineText } from '../sheet/logLines.model'
import { idOf, list, same } from '../sheet/logValues.model'
import { partnerDisplayName } from '../sheet/partnerDisplay.model'
import { isPartField } from '../sheet/partsTakenBack.model'
import { remakeChange, WHOLE } from '../sheet/remakeChange.model'

type Body = Readonly<Record<string, unknown>>

/**
 * The edit on the sheet as it is now: only what it moved, so another screen's
 * change beside it stays (`remakeChange`). An edit kept by an older version
 * has no `was` to tell what it moved: its values go on whole.
 */
export function refusedPatch({ op, was }: RefusedEdit, now: Body): Record<string, unknown> {
  const { updatedAt: _stamp, ...patch } = op.patch
  for (const field of op.unset ?? []) patch[field] = undefined
  if (was === undefined) return patch
  const old = Object.fromEntries(Object.keys(patch).map(field => [field, was[field]]))
  // A System or Module off moves the copies after it a key: by its place, never by the keys.
  const off = hasLoadout(now) ? removalMadeAgain(now, old, patch) : null
  const moved = Object.entries(patch)
    .filter(([field]) => off === null || !isPartField(field))
    .map(([field, after]) => ({
      field,
      before: old[field],
      after: PART_MARKS.has(field) ? standingMarks(old[field], after, was, now) : after
    }))
  return { ...remakeChange(moved, now), ...off }
}

const hasLoadout = (body: Body): body is Body & Mech =>
  Array.isArray(body.systems) && Array.isArray(body.modules)

/** What is kept of a Mech's parts by each copy's key. */
const PART_MARKS: ReadonlySet<string> = new Set([
  'systemConditions',
  'moduleConditions',
  'itemUses'
])

/**
 * The marks the edit left, less those on a part a copy has gone on or off since
 * (`was`: the Mech as it stood): the key names another copy by now, or none.
 */
function standingMarks(before: unknown, after: unknown, was: Body, now: Body): unknown {
  const [old, made] = [keyed(before), keyed(after)]
  if (!hasLoadout(was) || !hasLoadout(now) || !old || !made) return after
  const marks = { ...made }
  for (const key of new Set([...Object.keys(old), ...Object.keys(made)])) {
    if (sameCopies(now, was, key)) continue
    if (key in old) marks[key] = old[key]
    else delete marks[key]
  }
  return marks
}

/** Whether a value is a record or a list of them: told by what differs in it, not whole. */
const deep = (value: unknown): boolean =>
  Array.isArray(value)
    ? value.some(each => typeof each === 'object')
    : typeof value === 'object' && value !== null

/** What an absent value stands for, by its field or the record it is in. */
const ABSENT: Record<string, string> = {
  equipmentUses: buildAccountCopy('refusedFull'),
  itemUses: buildAccountCopy('refusedFull'),
  currentSP: buildAccountCopy('refusedFull'),
  currentEP: buildAccountCopy('refusedFull'),
  currentHeat: '0',
  equipmentConditions: buildAccountCopy('refusedIntact'),
  systemConditions: buildAccountCopy('refusedIntact'),
  moduleConditions: buildAccountCopy('refusedIntact'),
  usedToggles: buildAccountCopy('refusedNo'),
  maxSpOverride: buildSheetCopy('logBook'),
  maxEpOverride: buildSheetCopy('logBook'),
  maxHeatOverride: buildSheetCopy('logBook')
}

/** A key of a record in words: the book's thing, or the field; none for a bare id. */
function keyName(key: string): string | undefined {
  if (/^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(key)) return undefined
  const slug = slugOfCopy(key)
  const part = resolveSystemRef(slug) ?? resolveModuleRef(slug)
  if (part && slug !== key) {
    return buildAccountCopy('refusedCopy', { name: part.name, copy: key.slice(slug.length + 1) })
  }
  const thing = part ?? resolveEquipment(key) ?? SalvageUnionReference.Abilities.getBySlug(key)
  return thing?.name ?? (/^[a-z][a-zA-Z]*$/.test(key) ? fieldLabel(key) : key)
}

/** One thing in a list: its name, or what it says. */
function thingName(item: unknown): string {
  if (typeof item !== 'object' || item === null) return String(item)
  if ('hostRef' in item) return partnerDisplayName(item as PartnerInstance)
  if ('name' in item) return String(item.name)
  return Object.values(item)
    .filter(value => value !== '' && typeof value !== 'object')
    .join(' ')
}

function leafText(value: unknown, absent: string): string {
  if (value === undefined || value === null || value === '') return absent
  if (typeof value === 'boolean') return buildAccountCopy(value ? 'refusedYes' : 'refusedNo')
  if (Array.isArray(value)) return value.length === 0 ? absent : value.map(leafValue).join(', ')
  return leafValue(value)
}

/** A slug in a list by the book's name; a condition as the sheet writes it. */
function leafValue(value: unknown): string {
  if (value === 'intact') return buildAccountCopy('refusedIntact')
  if (value === 'damaged') return buildAccountCopy('refusedDamaged')
  if (value === 'destroyed') return buildAccountCopy('refusedDestroyed')
  return typeof value === 'string'
    ? (resolveSystemRef(value)?.name ?? resolveModuleRef(value)?.name ?? value)
    : String(value)
}

/** Each thing that differs between two records or lists of them, a line each. */
function differences(label: string, before: unknown, after: unknown, absent: string): string[] {
  if (same(before, after)) return []
  const [oldList, newList] = [list(before), list(after)]
  if ((deep(before) || deep(after)) && oldList && newList) {
    const match = (items: readonly unknown[], item: unknown) => {
      const id = idOf(item)
      return id === undefined ? undefined : items.find(other => idOf(other) === id)
    }
    const names = (items: unknown[]) => items.map(thingName).join(', ')
    const off = without(oldList, newList)
    const removed = off.filter(item => match(newList, item) === undefined)
    const added = without(newList, oldList).filter(item => match(oldList, item) === undefined)
    return [
      ...(removed.length > 0
        ? [`${label}: ${buildSheetCopy('logRemoved', { names: names(removed) })}`]
        : []),
      ...(added.length > 0
        ? [`${label}: ${buildSheetCopy('logAdded', { names: names(added) })}`]
        : []),
      ...off.flatMap(item => {
        const other = match(newList, item)
        return other === undefined
          ? []
          : differences(`${label}, ${thingName(item)}`, item, other, absent)
      })
    ]
  }
  const [oldKeyed, newKeyed] = [keyed(before), keyed(after)]
  if ((deep(before) || deep(after)) && oldKeyed && newKeyed) {
    return [...new Set([...Object.keys(oldKeyed), ...Object.keys(newKeyed)])].flatMap(key => {
      const name = keyName(key)
      return differences(
        name === undefined ? label : `${label}, ${name}`,
        oldKeyed[key],
        newKeyed[key],
        ABSENT[key] ?? absent
      )
    })
  }
  return [
    lineText({
      key: label,
      label,
      before: leafText(before, absent),
      after: leafText(after, absent)
    })
  ]
}

/** What each absent number on the unit stands for: a full pool, 0 Heat. */
function defaultsOf({ unit, op }: RefusedEdit, state: UnitsState): LogDefaults {
  if (unit !== 'pilot' && unit !== 'mech') return {}
  const { pilot, mech, crawler } = resolveSheetComposition({
    kind: unit,
    id: op.unitId,
    links: state.softLinks,
    store: state
  })
  if (unit === 'pilot') return pilot ? logDefaults({ kind: 'pilot', entity: pilot, crawler }) : {}
  return mech ? logDefaults({ kind: 'mech', entity: mech, pilotAbilities: pilot?.abilities }) : {}
}

/**
 * The edit's lines, the sheet's value then what Apply again leaves there; none
 * when nothing is left to change. Without the book's data (`named` false), the
 * fields alone.
 */
export function refusedLines(edit: RefusedEdit, state: UnitsState, named = true): string[] {
  const { op, unit } = edit
  const now = (state.get(unit, op.unitId) ?? {}) as Record<string, unknown>
  const patch = refusedPatch(edit, now)
  const rows = entityLog([
    { ...op, patch, unset: [], author: '', state: 'applied', seq: null, before: now }
  ]).filter(row => !same(row.before, row.after))
  if (!named) return rows.map(row => fieldLabel(row.field))
  const plain = rows.filter(row => !deep(row.before) && !deep(row.after))
  return [
    ...logChanges(plain, defaultsOf(edit, state)).flatMap(change => change.lines.map(lineText)),
    ...rows
      .filter(row => !plain.includes(row))
      .flatMap(({ field, before, after }) =>
        WHOLE.has(field)
          ? [fieldLabel(field)]
          : differences(
              fieldLabel(field),
              before,
              after,
              ABSENT[field] ?? buildSheetCopy('logNone')
            )
      )
  ]
}
