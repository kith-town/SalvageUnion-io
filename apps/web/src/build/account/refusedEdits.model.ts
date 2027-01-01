/**
 * What a refused offline edit would change on the sheet as it is now: the
 * patch Apply again writes, and its lines in the Change Log's own words.
 */

import { slugOfCopy } from 'game-domain/itemCopies'
import { alignUnit, WHOLE } from 'game-domain/ops/align'
import type { PartnerInstance } from 'game-domain/schemas/partner'
import { madeAgain, valueAt } from 'kithtown/saving'
import type { SaveAskWords } from 'kithtown/ui/save-ask'
import { SalvageUnionReference } from 'salvageunion-reference'
import { resolveModuleRef, resolveSystemRef } from 'salvageunion-reference/rules'
import { resolveEquipment } from '../../lib/rules/pilotInventory'
import { buildAccountCopy } from '../../messages/build-account'
import { buildSheetCopy } from '../../messages/build-sheet'
import { headSeqOf } from '../../replica/replica'
import type { UnitsState } from '../../replica/units'
import type { Question, RefusedEdit } from '../../replica/waitingEdits'
import { entityLog } from '../../rooms/ops'
import { logChanges, logDefaults } from '../sheet/changeLog.model'
import { resolveSheetComposition } from '../sheet/composition.model'
import type { LogDefaults } from '../sheet/logLines.model'
import { fieldLabel, lineText } from '../sheet/logLines.model'
import { idOf, keyed, list, same, without } from '../sheet/logValues.model'
import { partnerDisplayName } from '../sheet/partnerDisplay.model'
import { unitName } from './keptHere.model'

type Body = Readonly<Record<string, unknown>>

/**
 * The edit on the sheet as it is now: only what it moved, so another screen's
 * change beside it stays (`madeAgain`). An edit kept by an older version
 * has no `was` to tell what it moved: its values go on whole.
 */
export function refusedPatch(
  { op, was }: Pick<RefusedEdit, 'op' | 'was'>,
  now: Body
): Record<string, unknown> {
  const { patch, unset } =
    was === undefined
      ? { patch: withoutStamp(op.patch), unset: op.unset ?? [] }
      : madeAgain({ op, was }, now, { align: alignUnit })
  return { ...patch, ...Object.fromEntries(unset.map(field => [field, undefined])) }
}

const withoutStamp = ({ updatedAt: _, ...patch }: Body): Body => patch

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
  // One choice's picks come as one value (`alignUnit`).
  if (Array.isArray(value)) return value.flat(2).map(leafValue).join(', ') || absent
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
function defaultsOf(
  { unit, op }: Pick<RefusedEdit, 'unit' | 'op'>,
  state: UnitsState
): LogDefaults {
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

/**
 * Whether the sheet, on a copy no older than the one the question was put on,
 * already has the player's side of it: there is nothing left to ask.
 */
export function isSettled(question: Question, state: UnitsState): boolean {
  const { unit, op } = question
  const now = state.get(unit, op.unitId) as Body | null
  return (
    now !== null &&
    (headSeqOf(unit, op.unitId) ?? 0) >= (op.baseSeq ?? 0) &&
    Object.keys(refusedPatch(question, now)).length === 0
  )
}

/** What a question is about, in words, and the value it stands for while it has none. */
function questionOf({ op, was, ask }: Question, now: Body): { what: string; absent: string } {
  const [field = '', ...rest] = ask.path
  const names = [fieldLabel(field)]
  let absent = ABSENT[field] ?? buildSheetCopy('logNone')
  let at: string[] = [field]
  // As the path names them: `alignUnit`'s.
  const { mine } = alignUnit(was ?? {}, { ...now, ...was, ...op.patch }, now)
  for (const key of rest) {
    at = [...at, key]
    if (key === 'thing') continue
    absent = ABSENT[key] ?? absent
    if (key === 'condition') {
      absent = buildAccountCopy('refusedIntact')
      continue
    }
    if (key === 'uses') absent = buildAccountCopy('refusedFull')
    const thing = valueAt(mine, at)
    const isNamed =
      typeof thing === 'object' && thing !== null && ('name' in thing || 'hostRef' in thing)
    const name = isNamed ? thingName(thing) : keyName(key.replace(/\+[mt]\d+$/, ''))
    if (name !== undefined) names.push(name)
  }
  return { what: names.join(', '), absent }
}

/** The value the sheet has now where the question is. */
const theirsNow = ({ ask, was }: Question, now: Body): unknown =>
  valueAt(alignUnit(was ?? {}, now, now).theirs, ask.path)

/** A question as the kit's dialog puts it (`kithtown/ui/save-ask`). */
export function questionWords(question: Question, state: UnitsState): SaveAskWords {
  const { unit, op, ask } = question
  const now = (state.get(unit, op.unitId) ?? {}) as Record<string, unknown>
  const theirs = theirsNow(question, now)
  const [field = ''] = ask.path
  const [line] =
    ask.path.length > 1
      ? []
      : logChanges(
          entityLog([
            {
              ...op,
              patch: { [field]: ask.mine },
              unset: [],
              author: '',
              state: 'applied',
              seq: null,
              before: { [field]: theirs }
            }
          ]),
          defaultsOf(question, state)
        ).flatMap(change => change.lines)
  const { what, absent } = questionOf(question, now)
  const isSaid = line !== undefined && 'before' in line
  return {
    heading: buildAccountCopy('askHeading', { what: isSaid ? line.label : what }),
    message: buildAccountCopy('askMessage', { name: unitName({ unit, id: op.unitId }) }),
    mine: isSaid ? line.after : leafText(ask.mine, absent),
    theirs: isSaid ? line.before : leafText(theirs, absent)
  }
}
