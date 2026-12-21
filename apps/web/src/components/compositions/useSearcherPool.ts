/**
 * `EntitySearcher`'s pool: the collection it searches, the text query and the
 * facet chips over it, and what survives them. Persistence-agnostic like the
 * searcher: `selected` is the caller's, read here only for the Status facet
 * and the on-sheet count.
 */

import { useMemo, useState } from 'react'
import type { EntitySchemaName } from 'salvageunion-reference'
import {
  isSchemaName,
  SalvageUnionReference,
  searchIn,
  techLevelRank
} from 'salvageunion-reference'
import { compositionsCopy } from '../../messages/components-compositions'
import type {
  EntityLike,
  FacetConfig,
  FacetRowConfig,
  PoolEntity,
  TechLevelLike
} from './entitySearcherTypes'
import { carriedTraits, namedBy } from './searcherFacts'

/** The Tech level row's label: the one row the toolbar may set inline. */
export const TECH_LEVEL_ROW = compositionsCopy('techLevel')

function tlLabel(tl: TechLevelLike): string {
  return typeof tl === 'number' ? `TL${tl}` : tl === 'B' ? 'Bio' : 'Nanite'
}

function tlSwatch(tl: TechLevelLike): string {
  return `var(--color-tl-${typeof tl === 'number' ? tl : tl.toLowerCase()})`
}

function toggleIn<T>(set: Set<T>, value: T, setter: (s: Set<T>) => void) {
  const next = new Set(set)
  if (next.has(value)) next.delete(value)
  else next.add(value)
  setter(next)
}

/** A trait is searched for by this much of its name or more ("hot"). */
const TRAIT_QUERY_MIN = 3

type SearcherPoolOptions = {
  schema: EntitySchemaName
  selected: string[]
  idOf: (item: EntityLike) => string
  filter?: (item: EntityLike) => boolean
  facets?: FacetConfig
  /** The caller's own entities, searched instead of the collection. */
  entities?: readonly PoolEntity[]
  /** The query the field opens with. */
  initialQuery?: string
  /** A browser chooses nothing, so it has no Status facet. */
  browse: boolean
  /** The chosen-list noun, for the Status facet's "… only" chip. */
  chosenLabel: string
  /** The Tech Level the picker opens on (`EntitySearcher`'s `techLevel`). */
  homeTechLevel?: number
}

/** Whether `tl` is above `home`: a lettered level (Bio, Nanite) always is. */
export function aboveTechLevel(tl: TechLevelLike | undefined, home: number | undefined): boolean {
  if (home === undefined || tl === undefined) return false
  return typeof tl !== 'number' || tl > home
}

type SearcherPool = {
  query: string
  setQuery: (query: string) => void
  /** The whole collection, narrowed by `filter`, sorted by TL then name. */
  pool: PoolEntity[]
  /** The pool after the query and every active facet. */
  visible: PoolEntity[]
  /**
   * What the query NAMES in a Tech Level that is switched off (r4 E5): it
   * passes every other facet, and is listed under "In other Tech Levels".
   */
  outside: PoolEntity[]
  /** How many Tech level chips are set: the toolbar's own row, not Filters'. */
  activeTechLevels: number
  /** Copies of pool entities in `selected`. */
  totalOnSheet: number
  /** Copies of `item` in `selected`. */
  countOf: (item: EntityLike) => number
  /** The facet rows, minus the "Show" row. */
  facetRows: FacetRowConfig[]
  /** The Status facet's "Show" row, or null when it is off. */
  showRow: FacetRowConfig | null
  /** How many facet chips are narrowing the pool. */
  activeFilters: number
  /** Drop the Tech level chips: every level shows. Null when none is set. */
  showAllTechLevels: (() => void) | null
}

export function useSearcherPool({
  schema,
  selected,
  idOf,
  filter,
  facets,
  entities,
  initialQuery = '',
  browse,
  chosenLabel,
  homeTechLevel
}: SearcherPoolOptions): SearcherPool {
  const [query, setQuery] = useState(initialQuery)
  // Opens on the home Tech Level and every numbered one under it; the chips
  // (and "Show all Tech Levels") widen it from there.
  const [activeTls, setActiveTls] = useState<Set<TechLevelLike>>(() => {
    const home = new Set<TechLevelLike>()
    if (homeTechLevel !== undefined) for (let tl = 1; tl <= homeTechLevel; tl++) home.add(tl)
    return home
  })
  const [activeCats, setActiveCats] = useState<Set<string>>(() => new Set())
  const [activeTraits, setActiveTraits] = useState<Set<string>>(() => new Set())
  const [status, setStatus] = useState<'all' | 'equipped' | 'available'>('all')

  // Base pool — the whole collection, optionally narrowed, sorted by TL then name.
  const pool = useMemo(() => {
    const items: PoolEntity[] = entities
      ? entities.filter(item => (filter ? filter(item) : true))
      : SalvageUnionReference.findAllIn(schema, item => (filter ? filter(item) : true))
    return [...items].sort(
      facets?.order ??
        ((a, b) => {
          const ta = a.techLevel
          const tb = b.techLevel
          if (ta !== undefined && tb !== undefined && ta !== tb)
            return techLevelRank(ta) - techLevelRank(tb)
          return a.name.localeCompare(b.name)
        })
    )
  }, [schema, filter, entities, facets?.order])

  // Available facet options, derived from the pool. A facet with <2 options is
  // useless, so it hides itself (also hides TL/traits on schemas that lack them).
  const tlOptions = useMemo(() => {
    const present = new Set(pool.map(i => i.techLevel).filter((t): t is TechLevelLike => t != null))
    return [...present].sort((a, b) => techLevelRank(a) - techLevelRank(b))
  }, [pool])

  const traitOptions = useMemo(() => {
    const s = new Set<string>()
    for (const i of pool) for (const t of carriedTraits(i)) s.add(t)
    return [...s].sort((a, b) => a.localeCompare(b))
  }, [pool])

  const catOptions = useMemo(() => {
    if (!facets?.category) return []
    const s = new Set<string>()
    for (const i of pool) {
      const c = facets.category.of(i)
      if (c) s.add(c)
    }
    return [...s].sort((a, b) => a.localeCompare(b))
  }, [pool, facets])

  const showTl = facets?.techLevel !== false && tlOptions.length >= 2
  const showTraits = facets?.traits !== false && traitOptions.length >= 2
  const showCat = !!facets?.category && catOptions.length >= 2
  const showStatus = !browse && facets?.status !== false

  // Identity helpers — detection and emission share `idOf`.
  const countOf = (item: EntityLike) => selected.filter(ref => ref === idOf(item)).length

  // Text search preserves the ranked order the package returns.
  const searchOrder = useMemo(() => {
    const q = query.trim()
    if (!q) return null
    // A meta collection (the actions) is not in the search index: match its names.
    // Nor are a caller's own entities.
    const ranked: EntityLike[] =
      isSchemaName(schema) && !entities
        ? searchIn(schema, q)
        : pool.filter(item => item.name.toLowerCase().includes(q.toLowerCase()))
    const order = new Map<string, number>()
    ranked.forEach((e, i) => {
      order.set(e.id, i)
    })
    // A trait's name finds every part that carries it (r5 E2), after the
    // parts the words themselves found.
    const trait = q.toLowerCase()
    if (trait.length >= TRAIT_QUERY_MIN) {
      for (const item of pool) {
        if (order.has(item.id)) continue
        if (carriedTraits(item).some(name => name.toLowerCase().startsWith(trait))) {
          order.set(item.id, order.size)
        }
      }
    }
    return order
  }, [schema, query, pool, entities])

  const categoryOf = facets?.category?.of

  const later = facets?.later?.of
  const { visible, outside } = useMemo(() => {
    let list = pool
    if (searchOrder) {
      list = list
        .filter(i => searchOrder.has(i.id))
        .sort((a, b) => (searchOrder.get(a.id) ?? 0) - (searchOrder.get(b.id) ?? 0))
    }
    const inTl = (item: PoolEntity) =>
      !(showTl && activeTls.size) || (item.techLevel != null && activeTls.has(item.techLevel))
    const passes = (item: PoolEntity) => {
      if (showTraits && activeTraits.size) {
        const types = new Set(carriedTraits(item))
        if (![...activeTraits].some(t => types.has(t))) return false
      }
      if (showCat && activeCats.size && categoryOf) {
        const c = categoryOf(item)
        if (!(c && activeCats.has(c))) return false
      }
      if (showStatus && status !== 'all') {
        const has = selected.includes(idOf(item))
        if (status === 'equipped' && !has) return false
        if (status === 'available' && has) return false
      }
      return true
    }
    const q = query.trim()
    const shown = list.filter(item => inTl(item) && passes(item))
    // What the pick does not meet yet goes last, in its own order (r7 D5).
    return {
      visible: later ? [...shown.filter(i => !later(i)), ...shown.filter(later)] : shown,
      outside: q ? list.filter(item => !inTl(item) && passes(item) && namedBy(item, q)) : []
    }
  }, [
    query,
    pool,
    searchOrder,
    showTl,
    activeTls,
    showTraits,
    activeTraits,
    showCat,
    activeCats,
    categoryOf,
    showStatus,
    status,
    selected,
    idOf,
    later
  ])

  const totalOnSheet = useMemo(
    () => pool.reduce((n, item) => n + selected.filter(ref => ref === idOf(item)).length, 0),
    [pool, selected, idOf]
  )

  // Facet rows as one config map, each a Field over its Segmented. The
  // "Show" row stays separate so the toolbar always folds it behind Filters.
  const facetRows: FacetRowConfig[] = []
  if (showTl)
    facetRows.push({
      label: TECH_LEVEL_ROW,
      chips: tlOptions.map(tl => ({
        key: String(tl),
        label: tlLabel(tl),
        active: activeTls.has(tl),
        onClick: () => toggleIn(activeTls, tl, setActiveTls),
        swatchStyle: tlSwatch(tl)
      }))
    })
  if (showCat && facets?.category)
    facetRows.push({
      label: facets.category.label,
      chips: catOptions.map(c => ({
        key: c,
        label: c,
        active: activeCats.has(c),
        onClick: () => toggleIn(activeCats, c, setActiveCats)
      }))
    })
  if (showTraits)
    facetRows.push({
      label: 'Traits',
      chips: traitOptions.map(t => ({
        key: t,
        label: t,
        active: activeTraits.has(t),
        onClick: () => toggleIn(activeTraits, t, setActiveTraits)
      }))
    })
  const showRow: FacetRowConfig | null = showStatus
    ? {
        label: 'Show',
        chips: (
          [
            ['all', 'All'],
            ['equipped', `${chosenLabel} only`],
            ['available', compositionsCopy('notYetAdded')]
          ] as const
        ).map(([value, label]) => ({
          key: value,
          label,
          active: status === value,
          onClick: () => setStatus(value)
        }))
      }
    : null

  const activeFilters =
    (showTl ? activeTls.size : 0) +
    (showCat ? activeCats.size : 0) +
    (showTraits ? activeTraits.size : 0) +
    (showStatus && status !== 'all' ? 1 : 0)

  return {
    query,
    setQuery,
    pool,
    visible,
    outside,
    activeTechLevels: showTl ? activeTls.size : 0,
    totalOnSheet,
    countOf,
    facetRows,
    showRow,
    activeFilters,
    showAllTechLevels: showTl && activeTls.size > 0 ? () => setActiveTls(new Set()) : null
  }
}
