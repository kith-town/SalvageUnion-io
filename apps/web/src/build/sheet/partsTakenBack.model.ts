/**
 * The Change Log's Undo of a System or Module put on or taken off: the copies on
 * the Mech may have moved a key since, so it goes by its place in the loadout.
 */

import {
  addedCopy,
  additionTakenBack,
  copyKeys,
  PART_FIELDS,
  removalTakenBack,
  removedCopy,
  slugOfCopy
} from 'game-domain/itemCopies'
import type { CargoLot } from 'game-domain/schemas/cargoLot'
import type { Mech } from 'game-domain/schemas/mech'
import { copyNow } from '../../lib/cargo/mountsBack'
import { lotAsMounted, lotOfInstalled } from '../../lib/cargo/partLots'
import type { LogChange, LogField } from './changeLog.model'
import { MERGED } from './changeStory.model'
import type { Keyed } from './logValues.model'

/** Whether a field is one a loadout's copies are kept in. */
export const isPartField = (field: string): boolean =>
  (PART_FIELDS as readonly string[]).includes(field)

const LOADOUT = ['systems', 'modules']
const BY_COPY = ['systemConditions', 'moduleConditions', 'itemUses']

const listOf = (value: unknown): unknown[] => (Array.isArray(value) ? value : [])

/** Whether a write that added parts also moved a mark of a part that is not the last on its list. */
const marksBeside = (before: Keyed, after: Keyed): boolean => {
  const added = LOADOUT.map(field => copyKeys(listOf(after[field]) as string[]).at(-1))
  return BY_COPY.some(field => {
    const [was, is] = [(before[field] ?? {}) as Keyed, (after[field] ?? {}) as Keyed]
    return Object.keys({ ...was, ...is }).some(key => was[key] !== is[key] && !added.includes(key))
  })
}

/** The number a copy put on at `ts` has among its part's now, those taken back since counted out. */
const numberNow = (mechId: string, ts: number) => (slug: string, copy: number) =>
  copyNow(mechId, slug, copy, ts)

/** Each part a change put on: its slug, and how many copies the change left. */
export function partsPutOn({
  fields
}: Pick<LogChange, 'fields'>): { slug: string; copy: number }[] {
  return fields.flatMap(({ field, before, after }) => {
    if (!LOADOUT.includes(field)) return []
    const [had, has] = [listOf(before), listOf(after)]
    return [...new Set(has)].flatMap(slug => {
      const copy = count(has, slug)
      return copy > count(had, slug) ? [{ slug: String(slug), copy }] : []
    })
  })
}

const side = (fields: readonly LogField[], which: 'before' | 'after') =>
  Object.fromEntries(fields.map(one => [one.field, one[which] ?? undefined]))

/**
 * A System or Module change taken back by its place, never by the keys it left:
 * a removed one goes back (`removalTakenBack`), an added one comes off with
 * what has been marked on it since (`additionTakenBack`).
 */
export function partsTakenBack(
  { fields, ts = 0 }: Pick<LogChange, 'fields'> & { ts?: number },
  now: Keyed
) {
  if (!Array.isArray(now.systems) || !Array.isArray(now.modules)) return null
  const mech = now as unknown as Mech
  const [before, after] = [side(fields, 'before'), side(fields, 'after')]
  const removal = removalTakenBack(mech, before, after)
  if (removal !== null) return removal
  // An edit made offline can hold a mark on another part too: that goes back by its key.
  return marksBeside(before, after)
    ? null
    : additionTakenBack(mech, before, after, numberNow(mech.id, ts))
}

const count = (list: unknown[], slug: unknown) => list.filter(each => each === slug).length

type PartMoves = { off: Map<unknown, boolean>; on: Map<unknown, boolean> }

/** The parts a change took off and put on, each with whether another copy was on the Mech too. */
function partsMoved({ fields }: Pick<LogChange, 'fields'>): PartMoves {
  const moves: PartMoves = { off: new Map(), on: new Map() }
  for (const { field, before, after } of fields) {
    if (!LOADOUT.includes(field)) continue
    const [had, has] = [listOf(before), listOf(after)]
    for (const slug of new Set([...had, ...has])) {
      const [was, is] = [count(had, slug), count(has, slug)]
      if (was > is) moves.off.set(slug, was > 1)
      if (is > was) moves.on.set(slug, was > 0)
    }
  }
  return moves
}

/** The parts whose condition or Uses a change moved. */
const partsMarked = ({ fields }: LogChange): Set<string> =>
  new Set(
    fields
      .filter(({ field }) => BY_COPY.includes(field))
      .flatMap(({ before, after }) => {
        const [was, is] = [(before ?? {}) as Keyed, (after ?? {}) as Keyed]
        return Object.keys({ ...was, ...is }).filter(key => was[key] !== is[key])
      })
      .map(slugOfCopy)
  )

type PartLot = { id: string; part: { slug: string; damaged?: boolean } }

const partLots = (list: unknown): PartLot[] =>
  listOf(list).filter((lot): lot is PartLot => (lot as Partial<PartLot>).part !== undefined)

/** The part lots a change put into a hold, and those it took out. */
function lotsMoved({ fields }: Pick<LogChange, 'fields'>): { into: PartLot[]; out: PartLot[] } {
  const lots = fields.find(({ field }) => field === 'cargoLots')
  const [had, has] = [partLots(lots?.before), partLots(lots?.after)]
  const lacks = (list: PartLot[], { id }: PartLot) => list.every(lot => lot.id !== id)
  return { into: has.filter(lot => lacks(had, lot)), out: had.filter(lot => lacks(has, lot)) }
}

/** The part lots a change altered where they lay: a repair, paid from the pool. */
function lotsMended({ fields }: Pick<LogChange, 'fields'>): PartLot[] {
  const lots = fields.find(({ field }) => field === 'cargoLots')
  const had = new Map(partLots(lots?.before).map(lot => [lot.id, lot]))
  return partLots(lots?.after).filter(lot => {
    const was = had.get(lot.id)
    return was !== undefined && likeness(was) !== likeness(lot)
  })
}

/** A part lot as its removal would have made it: which part, in what condition. */
const likeness = ({ part }: Pick<PartLot, 'part'>) => `${part.slug}:${part.damaged === true}`

/** The lot the copy a change took off made, or null where it took off no one copy. */
function lotTakenOff({ fields }: LogChange): string | null {
  const gone = removedCopy(side(fields, 'before'), side(fields, 'after'))
  const lot = gone && lotOfInstalled(gone.was, gone.kind, gone.index)
  return lot?.part ? likeness({ part: lot.part }) : null
}

/**
 * The changes a later one, still standing, holds in place (`changes` newest
 * first): a mark on one of several copies since one of them came off or went
 * back ahead of it, for the key it names is another copy's now; the removal whose
 * part was stored since (`stored`), for putting it back would leave one of each; and a
 * part's lot put into a hold it has left since, for the same reason.
 */
export function heldByLater(changes: readonly LogChange[]): LogChange[] {
  const moved = new Set<unknown>()
  // While a change reads as taken back or not, unlike now: its parts' keys, by its id.
  const between = new Map<string, unknown[]>()
  // The lots stored from a removal's toast whose removal is not reached yet.
  const stored: string[] = []
  // Each part lot's last move, by its id: whether it left the hold.
  const left = new Map<string, boolean>()
  return changes.filter(change => {
    const { off, on } = partsMoved(change)
    const { into, out } = lotsMoved(change)
    const marked = partsMarked(change)
    const takenOff = (off.size === 1 && lotTakenOff(change)) || ''
    between.delete(change.id)
    const astray = (slug: unknown) =>
      moved.has(slug) || [...between.values()].some(slugs => slugs.includes(slug))
    const held =
      stored.includes(takenOff) ||
      into.some(lot => left.get(lot.id) === true) ||
      (off.size === 0 && on.size === 0 && [...marked].some(astray))
    if (change.state !== 'applied') return held
    const beside = [...off, ...on].flatMap(([slug, others]) => (others ? [slug] : []))
    if (change.reverses) {
      for (const id of change.reverses.id.split(MERGED))
        if (!between.delete(id)) between.set(id, beside)
    } else if (!change.reversed) {
      // One put on goes last and moves no key, unless the marks moved with it.
      for (const slug of beside) if (off.has(slug) || marked.has(String(slug))) moved.add(slug)
      // One stored lot holds one removal: the newest it could have come from.
      if (stored.includes(takenOff)) stored.splice(stored.indexOf(takenOff), 1)
      if (change.stored) stored.push(...into.map(likeness))
      for (const lot of into) if (!left.has(lot.id)) left.set(lot.id, false)
      for (const lot of out) if (!left.has(lot.id)) left.set(lot.id, true)
    }
    return held
  })
}

/** One unit's half of a change being taken back: the fields to write, on the unit as it is now. */
type Half = { patch: Keyed; now: Keyed }

/**
 * Whether a part's lot that one half of a transfer took out of a hold and
 * another put into the other unit's has left there since, fitted or gone: the
 * transfer taken back would make two of it.
 */
export function lotsMovedOn(
  halves: readonly (Pick<LogChange, 'fields'> & Pick<Half, 'now'>)[]
): boolean {
  const out = new Set(halves.flatMap(half => lotsMoved(half).out.map(({ id }) => id)))
  return halves.some(half => {
    const here = new Set(partLots(half.now.cargoLots).map(({ id }) => id))
    const gone = ({ id }: PartLot) => !here.has(id)
    return (
      lotsMoved(half).into.some(lot => out.has(lot.id) && gone(lot)) || lotsMended(half).some(gone)
    )
  })
}

/**
 * A part's lot goes back to the hold it left as it is in the other one now: a
 * repair made there since stays made. Each half's lots are put right in place.
 */
export function lotsAsTheyAre(halves: readonly Half[]): void {
  const now = new Map(
    halves.flatMap(half => partLots(half.now.cargoLots).map(lot => [lot.id, lot]))
  )
  for (const { patch, now: held } of halves) {
    if (!Array.isArray(patch.cargoLots)) continue
    // One still in this hold was altered here, not moved: it goes back to how it read.
    const here = new Set(partLots(held.cargoLots).map(({ id }) => id))
    patch.cargoLots = (patch.cargoLots as CargoLot[]).map(lot =>
      here.has(lot.id) ? lot : (now.get(lot.id) ?? lot)
    )
  }
}

/**
 * Whether the Mech holds fewer copies of the part a Fit or a craft (`on`, the
 * Mech's half) put there than it left: one has come off since, so a copy still
 * there may be another's, and is neither put in a hold nor paid back.
 */
export function mountedIsGone(on: Pick<LogChange, 'fields' | 'ts'>, now: Keyed): boolean {
  const mech = now as unknown as Mech
  const held = [...listOf(mech.systems), ...listOf(mech.modules)]
  return partsPutOn(on).some(
    ({ slug, copy }) => count(held, slug) < numberNow(mech.id, on.ts)(slug, copy)
  )
}

/**
 * Taking back a Fit returns its part's lot as the part is on the Mech now, not
 * as it was fitted: each half's lots are put right in place. `fitted` is the
 * Mech's half of the change. False when the part is gone or Destroyed: there is
 * no lot to return, so the change stays.
 */
export function lotsUnfitted(
  fitted: Pick<LogChange, 'fields'> & { ts?: number },
  mech: Mech,
  halves: readonly Half[]
): boolean {
  const { on } = partsMoved(fitted)
  const place = addedCopy(
    mech,
    side(fitted.fields, 'before'),
    side(fitted.fields, 'after'),
    numberNow(mech.id, fitted.ts ?? 0)
  )
  return halves.every(({ patch, now }) => {
    if (!Array.isArray(patch.cargoLots)) return true
    const had = new Set(listOf(now.cargoLots).map(lot => (lot as CargoLot).id))
    const lots = (patch.cargoLots as CargoLot[]).map(lot =>
      !lot.part || !on.has(lot.part.slug) || had.has(lot.id)
        ? lot
        : place && lotAsMounted(mech, lot, place.index)
    )
    patch.cargoLots = lots
    return !lots.includes(null)
  })
}
