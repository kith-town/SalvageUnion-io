/**
 * Two of one System on a Mech are two Systems: one Damaged, one Intact, each
 * with its own Uses. The loadout lists slugs, so a copy is a slug and its
 * place among that slug's repeats, and its key in the maps kept beside the
 * loadout (`systemConditions`, `moduleConditions`, `itemUses`) is the slug
 * for the first and `slug#2`, `slug#3`… after it.
 *
 * The first copy keeps the bare slug, so fitting a second one moves nothing,
 * and a record written before copies were told apart reads its one entry as
 * the first copy's.
 */

/** Each entry of a loadout's key, in its order. */
export function copyKeys(slugs: readonly string[]): string[] {
  const seen = new Map<string, number>()
  return slugs.map(slug => {
    const copy = (seen.get(slug) ?? 0) + 1
    seen.set(slug, copy)
    return copyKey(slug, copy)
  })
}

const copyKey = (slug: string, copy: number): string => (copy > 1 ? `${slug}#${copy}` : slug)

/** The slug a copy's key belongs to. */
export const slugOfCopy = (key: string): string => key.replace(/#\d+$/, '')

type Parts = Pick<Loadout, 'systems' | 'modules'>

/** How many of a part are on the loadout. */
export const copiesOf = ({ systems, modules }: Parts, slug: string): number =>
  [...systems, ...modules].filter(each => each === slug).length

/**
 * Whether a copy's key still names the copy it did on `was`: none of its slug
 * has gone on or come off since, for a removal moves the keys after it.
 */
export function sameCopies(now: Parts, was: Parts, key: string): boolean {
  const slug = slugOfCopy(key)
  return copiesOf(now, slug) === copiesOf(was, slug)
}

/**
 * A map kept by copy once the loadout's entry at `index` goes: its own value
 * goes with it, and the copies after it each keep theirs under their new key.
 * The map itself where nothing moves.
 */
export function withoutCopy<V>(
  map: Record<string, V> | undefined,
  slugs: readonly string[],
  index: number
): Record<string, V> | undefined {
  const slug = slugs[index]
  if (map === undefined || slug === undefined) return map
  const keys = copyKeys(slugs).filter((_, at) => slugs[at] === slug)
  if (!keys.some(key => key in map)) return map
  const gone = copyKeys(slugs)[index]
  const left = keys.filter(key => key !== gone).map(key => map[key])
  const next = Object.fromEntries(Object.entries(map).filter(([key]) => !keys.includes(key)))
  left.forEach((value, at) => {
    if (value !== undefined) next[copyKey(slug, at + 1)] = value
  })
  return next
}

type Conditions = Record<string, 'intact' | 'damaged' | 'destroyed'>

type Loadout = {
  systems: string[]
  modules: string[]
  systemConditions?: Conditions
  moduleConditions?: Conditions
  itemUses?: Record<string, number>
  itemChoices?: Record<string, Record<string, string[]>>
}

export type PartKind = 'system' | 'module'

const slugsOf = (unit: Loadout, kind: PartKind) => (kind === 'system' ? unit.systems : unit.modules)

const listPatch = (kind: PartKind, slugs: string[]): Partial<Loadout> =>
  kind === 'system' ? { systems: slugs } : { modules: slugs }

const conditionsPatch = (kind: PartKind, map: Conditions | undefined): Partial<Loadout> =>
  kind === 'system' ? { systemConditions: map } : { moduleConditions: map }

/**
 * The fields a Mech or a companion writes as one installed copy comes off. The
 * options picked on it (`itemChoices`, kept by slug) go with the last copy.
 */
export function removeCopy(unit: Loadout, kind: PartKind, index: number): Partial<Loadout> {
  const slugs = slugsOf(unit, kind)
  const slug = slugs[index] ?? ''
  const was = kind === 'system' ? unit.systemConditions : unit.moduleConditions
  const left = slugs.filter((_, at) => at !== index)
  const conditions = withoutCopy(was, slugs, index)
  const itemUses = withoutCopy(unit.itemUses, slugs, index)
  const { [slug]: picked, ...itemChoices } = unit.itemChoices ?? {}
  return {
    ...listPatch(kind, left),
    ...(conditions === was ? {} : conditionsPatch(kind, conditions)),
    ...(itemUses === unit.itemUses ? {} : { itemUses }),
    ...(picked === undefined || left.includes(slug) ? {} : { itemChoices })
  }
}

const inserted = <T>(list: readonly T[], at: number, item: T): T[] => [
  ...list.slice(0, at),
  item,
  ...list.slice(at)
]

/**
 * Where the entry at `had[index]` goes back in `now`, which has moved since:
 * after the nearest that stood before it and is still there, else ahead of the
 * nearest that stood after it, else at the end.
 */
function placeBack(now: readonly string[], had: readonly string[], index: number): number {
  const standing = (at: number, from: number) => {
    const slug = had[at]
    const nth = had.slice(from, at + 1).filter(each => each === slug).length
    const places = now.flatMap((each, place) => (each === slug ? [place] : []))
    return places[Math.min(nth, places.length) - 1]
  }
  for (let at = index - 1; at >= 0; at--) {
    const place = standing(at, 0)
    if (place !== undefined) return place + 1
  }
  for (let at = index + 1; at < had.length; at++) {
    const place = standing(at, index + 1)
    if (place !== undefined) return place
  }
  return now.length
}

/**
 * The fields that put a removed copy back where it stood in `was`, on the unit
 * as it is now: the copies after it move up a key, each with what it holds now,
 * and its picked options come back where none stand.
 */
export function restoreCopy(
  unit: Loadout,
  was: Loadout,
  kind: PartKind,
  index: number
): Partial<Loadout> {
  const slug = slugsOf(was, kind)[index]
  const key = copyKeys(slugsOf(was, kind))[index]
  if (slug === undefined || key === undefined) return {}
  const now = slugsOf(unit, kind)
  const at = placeBack(now, slugsOf(was, kind), index)
  const slugs = inserted(now, at, slug)
  const place = slugs.slice(0, at).filter(each => each === slug).length
  const back = <V>(
    map: Record<string, V> | undefined,
    own: V | undefined
  ): Record<string, V> | undefined => {
    const keys = copyKeys(now).filter((_, at) => now[at] === slug)
    if (own === undefined && !keys.slice(place).some(each => map !== undefined && each in map))
      return map
    const values = inserted(
      keys.map(each => map?.[each]),
      place,
      own
    )
    const next = Object.fromEntries(
      Object.entries(map ?? {}).filter(([each]) => !keys.includes(each))
    )
    values.forEach((value, at) => {
      if (value !== undefined) next[copyKey(slug, at + 1)] = value
    })
    return next
  }
  const conditionsOf = (of: Loadout) =>
    kind === 'system' ? of.systemConditions : of.moduleConditions
  const conditions = back(conditionsOf(unit), conditionsOf(was)?.[key])
  const itemUses = back(unit.itemUses, was.itemUses?.[key])
  const picked = was.itemChoices?.[slug]
  return {
    ...listPatch(kind, slugs),
    ...(conditions === conditionsOf(unit) ? {} : conditionsPatch(kind, conditions)),
    ...(itemUses === unit.itemUses ? {} : { itemUses }),
    ...(picked === undefined || unit.itemChoices?.[slug] !== undefined
      ? {}
      : { itemChoices: { ...unit.itemChoices, [slug]: picked } })
  }
}

/** The fields a loadout's copies are kept in. */
export const PART_FIELDS = [
  'systems',
  'modules',
  'systemConditions',
  'moduleConditions',
  'itemUses',
  'itemChoices'
] as const

type PartFields = Partial<Record<keyof Loadout, unknown>>

export const sameValue = (a: unknown, b: unknown): boolean => {
  if (a === b) return true
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false
  const [left, right] = [Object.entries(a), Object.entries(b)]
  return (
    left.length === right.length &&
    left.every(([key, value]) => sameValue(value, (b as Record<string, unknown>)[key]))
  )
}

/** A map read as absent where it is empty: a write can leave either. */
const held = (value: unknown): unknown =>
  typeof value === 'object' && value !== null && Object.keys(value).length === 0
    ? undefined
    : (value ?? undefined)

/**
 * Where the copy at `was[index]` stands on the unit now: as many of its slug
 * ahead of it as there were, or the last left. `ahead` of those have come off
 * since, where any have. Undefined where none is left.
 */
export function copyPlace(
  unit: Loadout,
  was: Loadout,
  kind: PartKind,
  index: number,
  ahead = 0
): number | undefined {
  const had = slugsOf(was, kind)
  const slug = had[index]
  const places = slugsOf(unit, kind).flatMap((each, at) => (each === slug ? [at] : []))
  const copy = had.slice(0, index).filter(each => each === slug).length
  const gone = Math.min(ahead, had.filter(each => each === slug).length - places.length)
  return places[Math.min(copy - Math.max(0, gone), places.length - 1)]
}

/** One copy that came off (`removeCopy`): the loadout it stood on, as far as the write tells, and its place. */
type RemovedCopy = { was: Loadout; kind: PartKind; index: number }

/** The copy a write took off, given what the write moved. Null where it was anything else. */
export function removedCopy(before: PartFields, after: PartFields): RemovedCopy | null {
  const kinds = (['system', 'module'] as const).filter(kind => `${kind}s` in after)
  const [kind] = kinds
  if (kind === undefined || kinds.length > 1) return null
  const was = { systems: [], modules: [], ...before } as Loadout
  const left = after[`${kind}s`]
  const had = slugsOf(was, kind)
  if (!Array.isArray(had) || !Array.isArray(left) || left.length !== had.length - 1) return null
  const index = had.findIndex((_, at) => {
    const made: PartFields = removeCopy(was, kind, at)
    return PART_FIELDS.every(field =>
      sameValue(held(field in made ? made[field] : was[field]), held(after[field]))
    )
  })
  return index === -1 ? null : { was, kind, index }
}

/**
 * The fields that take back an older removal of one copy, given what the write
 * moved, on the unit as it is now. The keys it moved name other copies by now,
 * so they are never written back as they stood. Null where the write was
 * anything else.
 */
export function removalTakenBack(
  unit: Loadout,
  before: PartFields,
  after: PartFields
): Partial<Loadout> | null {
  const gone = removedCopy(before, after)
  return gone && restoreCopy(unit, gone.was, gone.kind, gone.index)
}

/**
 * The fields that make one copy's removal again on the unit as it is now, the
 * copies after it moving a key with what they hold now; none where no copy is
 * left. Null where the write was anything else.
 */
export function removalMadeAgain(
  unit: Loadout,
  before: PartFields,
  after: PartFields
): Partial<Loadout> | null {
  const gone = removedCopy(before, after)
  if (gone === null) return null
  const index = copyPlace(unit, gone.was, gone.kind, gone.index)
  return index === undefined ? {} : removeCopy(unit, gone.kind, index)
}

/**
 * Where the copy one part's addition (`addCopy`) put on stands now, `numbered`
 * among its copies as the caller knows it (as it went on, where it does not).
 * Null where the write was anything else, or the part is gone.
 */
export function addedCopy(
  unit: Pick<Loadout, 'systems' | 'modules'>,
  before: PartFields,
  after: PartFields,
  numbered: (slug: string, copy: number) => number = (_, copy) => copy
): { kind: PartKind; index: number } | null {
  const kinds = (['system', 'module'] as const).filter(kind => `${kind}s` in after)
  const [kind] = kinds
  if (kind === undefined || kinds.length > 1) return null
  const had = before[`${kind}s`] ?? []
  const has = after[`${kind}s`]
  if (!Array.isArray(had) || !Array.isArray(has) || !sameValue(has.slice(0, -1), had)) return null
  const slug: unknown = has.at(-1)
  const copy = numbered(String(slug), has.filter(each => each === slug).length)
  const slugs = kind === 'system' ? unit.systems : unit.modules
  const places = slugs.flatMap((each, at) => (each === slug ? [at] : []))
  const index = places[Math.min(copy, places.length) - 1]
  return index === undefined ? null : { kind, index }
}

/**
 * The fields that take back one part's addition, on the unit as it is now: the
 * copy it added comes off with the condition and Uses it has had since, so none
 * are left for another. Null where `addedCopy` is.
 */
export function additionTakenBack(
  unit: Loadout,
  before: PartFields,
  after: PartFields,
  numbered?: (slug: string, copy: number) => number
): Partial<Loadout> | null {
  const added = addedCopy(unit, before, after, numbered)
  return added && removeCopy(unit, added.kind, added.index)
}

/** A map without `key`; the map itself where it holds none. */
function without<V>(map: Record<string, V> | undefined, key: string) {
  if (map === undefined || !(key in map)) return map
  const { [key]: _stale, ...rest } = map
  return rest
}

/**
 * The fields a Mech writes as a part goes on, last on its list: Intact, with
 * all of its Uses. An entry an older removal left under
 * the new copy's key is dropped, so the part does not arrive as the last one left.
 */
export function addCopy(unit: Loadout, kind: PartKind, slug: string): Partial<Loadout> {
  const slugs = [...slugsOf(unit, kind), slug]
  const key = copyKeys(slugs).at(-1) ?? slug
  const was = kind === 'system' ? unit.systemConditions : unit.moduleConditions
  const conditions = without(was, key)
  const itemUses = without(unit.itemUses, key)
  return {
    ...listPatch(kind, slugs),
    ...(conditions === was ? {} : conditionsPatch(kind, conditions)),
    ...(itemUses === unit.itemUses ? {} : { itemUses })
  }
}

/**
 * The maps a Mech writes with a whole new loadout (another Chassis, its
 * pattern brought in): only the copies it had and still has keep their
 * entries, so a part it gains arrives Intact. Only a map that changes is named.
 */
export function keptWithLoadout(
  unit: Loadout,
  loadout: Pick<Loadout, 'systems' | 'modules'>
): Partial<Loadout> {
  const still = (had: readonly string[], has: readonly string[]) => {
    const keys = copyKeys(had)
    return copyKeys(has).filter(key => keys.includes(key))
  }
  const systems = still(unit.systems, loadout.systems)
  const modules = still(unit.modules, loadout.modules)
  const only = <V>(map: Record<string, V> | undefined, keys: readonly string[]) =>
    map === undefined || Object.keys(map).every(key => keys.includes(key))
      ? undefined
      : Object.fromEntries(Object.entries(map).filter(([key]) => keys.includes(key)))
  const systemConditions = only(unit.systemConditions, systems)
  const moduleConditions = only(unit.moduleConditions, modules)
  const itemUses = only(unit.itemUses, [...systems, ...modules])
  return {
    ...(systemConditions === undefined ? {} : { systemConditions }),
    ...(moduleConditions === undefined ? {} : { moduleConditions }),
    ...(itemUses === undefined ? {} : { itemUses })
  }
}
