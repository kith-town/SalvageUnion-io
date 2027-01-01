/**
 * What a merge of two edits of one unit goes by (`kithtown/saving`, the queue's `align`). The body
 * names some things by their place: the second Red Laser is `red-laser#2` (`itemCopies.ts`), and is
 * `red-laser` once the first has come off. Here each has a name that stays put, the one it had on
 * the copy both edits were made from, so a mark made on one screen stays on its own part when
 * another screen takes off the one before it.
 */
import type { Aligned, Body } from 'kithtown/saving'
import { copyKeys, sameValue } from '../itemCopies'

/** One part on a loadout, with what is kept of it. */
type Part = { id: string; slug: string; condition?: unknown; uses?: unknown }
/** One thing in a list whose things have no id. */
type Thing = { id: string; thing: unknown }
/** Whose body: the start, or which of the two edits. */
type Side = 'b' | 'm' | 't'

/** Records that are one value: half of one photo and half of another is neither. */
export const WHOLE: ReadonlySet<string> = new Set(['photo', 'templateRef'])
/** Records of picks, each list one value: two screens that picked apart each made one pick. */
const PICKS: ReadonlySet<string> = new Set([
  'equipmentChoices',
  'itemChoices',
  'bayChoices',
  'choices'
])
/** Whether a path into an aligned body is to the picks of one choice. */
export const isPick = (path: readonly string[]): boolean => path.some(key => PICKS.has(key))
/** Lists without ids that may hold one thing twice: one put on by each screen is two. */
const REPEATS: ReadonlySet<string> = new Set(['equipment', 'injuries', 'naniteRolls'])
/** What tells the things in a list apart, where not the whole of each. */
const NAMED_BY: Record<string, string> = { crawlerBays: 'bayRef', traits: 'type' }
const LOADOUT = [
  ['systems', 'systemConditions'],
  ['modules', 'moduleConditions']
] as const

const isBody = (value: unknown): value is Body =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
const recordOf = (value: unknown): Body => (isBody(value) ? value : {})
const withId = (value: unknown): value is Body & { id: string } =>
  isBody(value) && typeof value.id === 'string'

/** The parts of one list, by the keys they have in this body. */
function partsOf(body: Body, list: string, conditions: string): Part[] {
  const slugs = body[list] as string[]
  const keys = copyKeys(slugs)
  return slugs.map((slug, at) => {
    const key = keys[at] as string
    const condition = recordOf(body[conditions])[key]
    const uses = recordOf(body.itemUses)[key]
    return {
      id: key,
      slug,
      ...(condition === undefined ? {} : { condition }),
      ...(uses === undefined ? {} : { uses })
    }
  })
}

const marksApart = (a: Part, b: Part): number =>
  Number(!sameValue(a.condition, b.condition)) + Number(!sameValue(a.uses, b.uses))

/**
 * Which of `had` are still here as `left`, which has fewer: in order, those whose marks differ
 * least; among equals, the last came off.
 */
function kept(had: readonly Part[], left: readonly Part[]): readonly Part[] {
  const [first, ...rest] = had
  const [next, ...others] = left
  if (first === undefined || next === undefined) return []
  if (had.length === left.length) return had
  const stays = [first, ...kept(rest, others)]
  const goes = kept(rest, left)
  const apart = (parts: readonly Part[]) =>
    parts.reduce((sum, part, at) => sum + marksApart(part, left[at] as Part), 0)
  return apart(stays) <= apart(goes) ? stays : goes
}

/** `now`'s parts under the names they have in `was`; one put on since has a name of its own, and its side's. */
function named(was: readonly Part[], now: readonly Part[], side: Side): Part[] {
  const names = new Map<Part, string>()
  for (const slug of new Set(now.map(part => part.slug))) {
    const [had, has] = [was, now].map(parts => parts.filter(part => part.slug === slug)) as [
      Part[],
      Part[]
    ]
    const stay = has.length < had.length ? kept(had, has) : had
    has.forEach((part, at) => {
      names.set(part, stay[at]?.id ?? `${slug}+${side}${at - had.length + 1}`)
    })
  }
  return now.map(part => ({ ...part, id: names.get(part) as string }))
}

/** A body, or a companion in one, with every name made to stay put; `was` is where it started. */
function shaped(body: Body, was: unknown, side: Side): Body {
  const start = recordOf(was)
  const out: Body = {}
  for (const [field, value] of Object.entries(body))
    out[field] =
      WHOLE.has(field) && value !== undefined
        ? [[value]]
        : PICKS.has(field)
          ? picksIn(value)
          : thingsIn(field, value, start[field], side)
  const keys = new Set<string>()
  for (const [list, conditions] of LOADOUT) {
    if (!Array.isArray(body[list]) || !Array.isArray(start[list])) continue
    const parts = partsOf(body, list, conditions)
    for (const { id } of parts) keys.add(id)
    out[list] = named(partsOf(start, list, conditions), parts, side)
  }
  // What is left beside the parts is a mark of one no longer there.
  for (const field of ['systemConditions', 'moduleConditions', 'itemUses'])
    if (isBody(body[field]))
      out[field] = Object.fromEntries(Object.entries(body[field]).filter(([key]) => !keys.has(key)))
  return out
}

/** Each list of picks as one value (`plainValue` undoes it). */
function picksIn(value: unknown): unknown {
  if (Array.isArray(value)) return [[value]]
  return isBody(value)
    ? Object.fromEntries(Object.entries(value).map(([key, each]) => [key, picksIn(each)]))
    : value
}

function thingsIn(field: string, value: unknown, was: unknown, side: Side): unknown {
  if (isBody(value)) return shaped(value, was, side)
  if (!Array.isArray(value)) return value
  if (value.length > 0 && value.every(withId)) {
    const start = Array.isArray(was) ? was.filter(withId) : []
    return value.map(each =>
      shaped(
        each,
        start.find(({ id }) => id === each.id),
        side
      )
    )
  }
  const nameOf = (thing: unknown) => {
    const by = NAMED_BY[field]
    return by && isBody(thing) ? String(thing[by]) : JSON.stringify(thing)
  }
  const had = (Array.isArray(was) ? was : []).map(nameOf)
  const seen = new Map<string, number>()
  return value.map((thing): Thing => {
    const name = nameOf(thing)
    const nth = (seen.get(name) ?? 0) + 1
    seen.set(name, nth)
    const isNew = REPEATS.has(field) && nth > had.filter(each => each === name).length
    return { id: isNew ? `${name}+${side}${nth}` : nth > 1 ? `${name}#${nth}` : name, thing }
  })
}

const isPart = (value: unknown): value is Part => isBody(value) && 'slug' in value && 'id' in value
const isThing = (value: unknown): value is Thing => isBody(value) && 'thing' in value

/** `shaped` undone. */
function plain(body: Body): Body {
  const out: Body = {}
  for (const [field, value] of Object.entries(body)) out[field] = plainValue(value)
  const uses: Body = { ...recordOf(body.itemUses) }
  for (const [list, conditions] of LOADOUT) {
    const parts = body[list]
    if (!Array.isArray(parts) || !parts.every(isPart)) continue
    const slugs = parts.map(part => part.slug)
    const keys = copyKeys(slugs)
    const marks: Body = { ...recordOf(body[conditions]) }
    parts.forEach((part, at) => {
      const key = keys[at] as string
      if (part.condition !== undefined) marks[key] = part.condition
      if (part.uses !== undefined) uses[key] = part.uses
    })
    out[list] = slugs
    out[conditions] = marks
  }
  out.itemUses = uses
  // A map with nothing in it is one the body does without.
  for (const [field, value] of Object.entries(out))
    if (isBody(value) && Object.keys(value).length === 0) delete out[field]
  return out
}

function plainValue(value: unknown): unknown {
  if (isBody(value)) return plain(value)
  if (!Array.isArray(value)) return value
  const [only] = value
  if (value.length === 1 && Array.isArray(only)) return only[0]
  return value.map(each => (isThing(each) ? plainValue(each.thing) : plainValue(each)))
}

/** An empty map and none at all read the same. */
const held = (value: unknown): unknown =>
  isBody(value) && Object.keys(value).length === 0 ? undefined : value

/** `body` with each map or list that another of `all` has and it lacks, empty: clearing one takes off what it held. */
function filled(body: Body, all: readonly Body[]): Body {
  const out = { ...body }
  for (const [field, value] of all.flatMap(each => Object.entries(each)))
    if (out[field] === undefined && !WHOLE.has(field))
      if (Array.isArray(value)) out[field] = []
      else if (isBody(value)) out[field] = {}
  return out
}

export function alignUnit(...sides: [base: Body, mine: Body, theirs: Body]): Aligned {
  const [base, mine, theirs] = sides.map(side => filled(side, sides)) as typeof sides
  const room = sides[2]
  return {
    base: shaped(base, base, 'b'),
    mine: shaped(mine, base, 'm'),
    theirs: shaped(theirs, base, 't'),
    back: merged => {
      const body = plain(merged)
      // What the merge leaves as the room has it is not written again for the order of its keys.
      for (const field of new Set([...Object.keys(body), ...Object.keys(room)]))
        if (sameValue(held(body[field]), held(room[field]))) {
          if (room[field] === undefined) delete body[field]
          else body[field] = room[field]
        }
      return body
    }
  }
}
