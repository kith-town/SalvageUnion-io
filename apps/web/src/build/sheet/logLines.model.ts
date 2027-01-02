/**
 * What one row of the Change Log says (`changeLog.model.ts` gathers a write's
 * rows into a change): each field by the name the sheet gives it, each value
 * in the book's or the player's words, never as the stored record.
 */

import { SalvageUnionReference } from 'salvageunion-reference'
import { resolveChassisRef, resolveModuleRef, resolveSystemRef } from 'salvageunion-reference/rules'
import { resolveClass } from '../../lib/classRef'
import { resolveEquipment } from '../../lib/rules/pilotInventory'
import { buildLogCopy } from '../../messages/build-log'
import { buildSheetCopy } from '../../messages/build-sheet'
import { usePatterns } from '../../replica/collections'
import type { EntityLogRow } from '../../rooms/ops'
import { recordLines } from './logRecords.model'
import { idOf, list, same } from './logValues.model'
import { injuriesNamed, usedMarksText } from './logWords.model'

/** One line of a change: a sentence, or a named value's before and after. */
export type LogLine =
  | { key: string; text: string }
  | {
      key: string
      label: string
      before: string
      after: string
      /** The player's own words (a Motto, a name), which a sentence quotes. */
      typed?: true
    }

/**
 * What an absent value stood for when the write was made: a pool nobody had
 * spent from is full, a tally nobody had added to is 0 (r3 B4). By field.
 */
export type LogDefaults = Readonly<Record<string, number>>

type NameOf = (slug: string) => string | undefined

/** Fields that hold a list of the book's things, and how each is named. */
const LISTS: Record<string, NameOf> = {
  systems: slug => resolveSystemRef(slug)?.name,
  modules: slug => resolveModuleRef(slug)?.name,
  abilities: slug => SalvageUnionReference.Abilities.getBySlug(slug)?.name,
  equipment: slug => resolveEquipment(slug)?.name,
  // Each already in words (`injuriesNamed`).
  injuries: line => line
}

/** Fields that hold one of the book's things, as the sheet labels it. */
export const REFS: Record<string, { label: string; name: NameOf }> = {
  chassisRef: {
    label: buildSheetCopy('logChassis'),
    name: slug => resolveChassisRef(slug)?.name
  },
  classRef: { label: buildSheetCopy('logClass'), name: slug => resolveClass(slug)?.name },
  originClassRef: {
    label: buildSheetCopy('logOriginClass'),
    name: slug => resolveClass(slug)?.name
  },
  // A Mech's pattern by its name, never its id (r8 E6).
  sourcePattern: {
    label: buildSheetCopy('logPattern'),
    name: id =>
      usePatterns.getState().mechPatterns.find(each => each.id === id)?.name ??
      buildSheetCopy('logPatternGone')
  }
}

/**
 * A stat's override, by the stat the sheet names (r8 E6): "Max SP: book → 15",
 * where an absent override is the book's figure.
 */
const OVERRIDES: Record<string, string> = {
  maxSpOverride: buildSheetCopy('logMaxSp'),
  maxEpOverride: buildSheetCopy('logMaxEp'),
  maxHeatOverride: buildSheetCopy('logMaxHeat'),
  maxHpOverride: buildSheetCopy('logMaxHp'),
  maxCargoOverride: buildSheetCopy('logMaxCargo')
}

const LABELS: Record<string, string> = {
  name: buildSheetCopy('logName'),
  callsign: buildSheetCopy('logCallsign'),
  currentHP: buildSheetCopy('logHp'),
  currentAP: buildSheetCopy('logAp'),
  currentSP: buildSheetCopy('logSp'),
  currentEP: buildSheetCopy('logEp'),
  currentHeat: buildSheetCopy('logHeat'),
  trainingPoints: buildSheetCopy('logTrainingPoints')
}

/** Fields that hold words the player typed. */
const TYPED: ReadonlySet<string> = new Set([
  'name',
  'callsign',
  'pronouns',
  'motto',
  'keepsake',
  'appearance',
  'background',
  'description',
  'quirk'
])

/** Where a list of the player's own things is kept, as a sentence names it. */
const PLACES: Record<string, string> = {
  genericInventory: buildSheetCopy('logInventory'),
  cargoLots: buildSheetCopy('logCargo')
}

/** `currentHP` → "HP", `maxHpOverride` → "Max HP". */
export function fieldLabel(field: string): string {
  const known = REFS[field]?.label ?? LABELS[field] ?? OVERRIDES[field]
  if (known) return known
  const words = field.replace(/([a-z0-9])([A-Z])/g, '$1 $2').split(' ')
  return words
    .map((word, i) =>
      /^[A-Z]{2,}$/.test(word)
        ? word
        : i === 0
          ? word[0]?.toUpperCase() + word.slice(1)
          : word.toLowerCase()
    )
    .join(' ')
}

/** What changed, by the name its sheet has for it: "HP", "Inventory". */
export const changedName = (field: string): string => {
  const name = PLACES[field] ?? fieldLabel(field)
  return `${name[0]?.toUpperCase()}${name.slice(1)}`
}

/** A logged value in full, or null for a record it has no words for. An absent side is stored as null. */
function valueText(value: unknown): string | null {
  if (value === undefined || value === null || value === '') return buildSheetCopy('logNone')
  if (typeof value === 'string') return value
  if (typeof value === 'number' || typeof value === 'boolean') return String(value)
  if (Array.isArray(value) && value.every(v => typeof v === 'string' || typeof v === 'number')) {
    return value.length === 0 ? buildSheetCopy('logNone') : value.join(', ')
  }
  // A list of named things (cargo lots, inventory lines) reads by their names,
  // each with its count where it has one: never the stored record.
  if (Array.isArray(value) && value.every(named)) {
    return value.length === 0 ? buildSheetCopy('logNone') : value.map(nameAndCount).join(', ')
  }
  return null
}

/** A cargo lot counts in `units` or `quantity`, an inventory line in `qty`. */
type Named = { name: string; units?: unknown; quantity?: unknown; qty?: unknown }

const named = (value: unknown): value is Named =>
  typeof value === 'object' &&
  value !== null &&
  typeof (value as { name?: unknown }).name === 'string'

const countOf = (item: Named): number =>
  [item.units, item.quantity, item.qty].find((n): n is number => typeof n === 'number') ?? 1

const nameAndCount = (item: Named): string =>
  countOf(item) > 1 ? `${item.name} ×${countOf(item)}` : item.name

const slugs = (value: unknown): string[] | null =>
  value === null || value === undefined
    ? []
    : Array.isArray(value) && value.every(v => typeof v === 'string')
      ? (value as string[])
      : null

/** What `from` holds that `to` does not, counting repeats. */
function missing(from: readonly string[], to: readonly string[]): string[] {
  const left = [...to]
  return from.filter(slug => {
    const at = left.indexOf(slug)
    if (at === -1) return true
    left.splice(at, 1)
    return false
  })
}

/** The things `items` holds that `others` does not: by id where they have one, else by value. */
const gone = (items: readonly Named[], others: readonly unknown[]): Named[] =>
  items.filter(
    item => !others.some(other => (idOf(item) ? idOf(other) === idOf(item) : same(other, item)))
  )

/** What one write took out of a list and put into it, by name; null for a field that is no such list. */
export function namesMoved({
  field,
  before,
  after
}: {
  field: string
  before?: unknown
  after?: unknown
}): { removed: string[]; added: string[] } | null {
  const nameOf = LISTS[field]
  const [had, has] = [slugs(before), slugs(after)]
  if (nameOf && had && has) {
    const names = (items: string[]) => items.map(slug => nameOf(slug) ?? slug)
    return { removed: names(missing(had, has)), added: names(missing(has, had)) }
  }
  const [were, are] = [list(before), list(after)]
  if (!PLACES[field] || !were?.every(named) || !are?.every(named)) return null
  return { removed: gone(were, are).map(nameAndCount), added: gone(are, were).map(nameAndCount) }
}

/**
 * A list of the player's own things (inventory lines, cargo lots) as what went
 * in, what came out and what changed in place, or null where it holds others.
 */
function placedLines(row: EntityLogRow): LogLine[] | null {
  const place = PLACES[row.field]
  const [before, after] = [list(row.before), list(row.after)]
  if (!place || !before?.every(named) || !after?.every(named)) return null
  const lines: LogLine[] = []
  const say = (key: string, items: readonly Named[]) =>
    items.length > 0 &&
    lines.push({
      key: `${row._id}:${key}`,
      text: buildSheetCopy(key === 'added' ? 'logAddedTo' : 'logRemovedFrom', {
        names: items.map(nameAndCount).join(', '),
        place
      })
    })
  say('removed', gone(before, after))
  say('added', gone(after, before))
  for (const item of after) {
    const was = before.find(other => idOf(item) !== undefined && idOf(other) === idOf(item))
    if (!was || same(was, item)) continue
    // Its count moved, or its name; anything else about it only says it changed.
    const renamed = was.name !== item.name
    const [from, to] = [renamed ? was.name : countOf(was), renamed ? item.name : countOf(item)]
    const key = `${row._id}:${idOf(item)}`
    lines.push(
      from === to
        ? { key, text: buildLogCopy('changed', { label: item.name }) }
        : { key, label: was.name, before: String(from), after: String(to) }
    )
  }
  return lines.length > 0 ? lines : null
}

export function rowLines(row: EntityLogRow, defaults: LogDefaults): LogLine[] {
  if (row.field === 'usedToggles') {
    return [{ key: row._id, text: usedMarksText(row.before, row.after) }]
  }
  const nameOf = LISTS[row.field]
  const injuries = row.field === 'injuries'
  const before = slugs(injuries ? injuriesNamed(row.before) : row.before)
  const after = slugs(injuries ? injuriesNamed(row.after) : row.after)
  if (nameOf && before && after) {
    const names = (list: string[]) => list.map(slug => nameOf(slug) ?? slug).join(', ')
    const removed = missing(before, after)
    const added = missing(after, before)
    const lines: LogLine[] = []
    if (removed.length > 0) {
      lines.push({
        key: `${row._id}:removed`,
        text: buildSheetCopy('logRemoved', { names: names(removed) })
      })
    }
    if (added.length > 0) {
      lines.push({
        key: `${row._id}:added`,
        text: buildSheetCopy('logAdded', { names: names(added) })
      })
    }
    if (lines.length > 0) return lines
  }
  const placed = placedLines(row)
  if (placed) return placed
  const records = recordLines(row.field, row.before, row.after)
  if (records && records.length > 0)
    return records.map((line, at) => ({ key: `${row._id}:${at}`, ...line }))
  const ref = REFS[row.field]
  const text = (value: unknown) =>
    ref && typeof value === 'string' && value !== '' ? (ref.name(value) ?? value) : valueText(value)
  // An absent number reads as what it stands for, on either side: a full
  // pool, 0 Heat (r3 B4, r5 C7), never "None".
  // An absent override is the book's figure (r8 E6).
  const filled = (value: unknown) =>
    value === null || value === undefined
      ? (defaults[row.field] ?? (row.field in OVERRIDES ? buildSheetCopy('logBook') : value))
      : value
  const label = fieldLabel(row.field)
  const [was, now] = [text(filled(row.before)), text(filled(row.after))]
  // Never the stored record (UX audit 44): what moved inside it is said as a change.
  if (was === null || now === null || (was === now && typeof row.after === 'object'))
    return [{ key: row._id, text: buildLogCopy('changed', { label }) }]
  return [
    {
      key: row._id,
      label,
      before: was,
      after: now,
      ...(TYPED.has(row.field) ? { typed: true as const } : {})
    }
  ]
}

/** A line in short, as a menu's Undo and a refused edit name it: "HP: 9 to 7". */
export function lineText(line: LogLine): string {
  return 'text' in line
    ? line.text
    : `${line.label}: ${line.before} ${buildSheetCopy('logTo')} ${line.after}`
}

/** A line as the Log says it: "HP changed from 9 to 7", "Added Rope to inventory". */
export function lineSentence(line: LogLine): string {
  if ('text' in line) return line.text
  const { label, typed } = line
  const none = buildSheetCopy('logNone')
  const say = (value: string) =>
    typed && value !== none ? buildSheetCopy('logQuoted', { value }) : value
  const [before, after] = [say(line.before), say(line.after)]
  if (line.before === none) return buildSheetCopy('logValueSet', { label, after })
  if (line.after === none) return buildSheetCopy('logValueCleared', { label, before })
  return buildSheetCopy('logValueChanged', { label, before, after })
}
