/**
 * Client-side matcher for the build-time compact search index
 * (`searchIndexTypes.ts` / `searchIndexBuild.ts`). It matches against one
 * concatenated `text` field rather than the ORM's per-field breakdown, which is
 * what keeps entity search decoupled from the ORM — no preload, no entity
 * corpus in the browser; matching runs against the fetched
 * `/search-index.json`.
 *
 * The matching and ranking RULES are not implemented here. Tokenising, the
 * AND-of-tokens rule with its name-only typo forgiveness, and the name-priority
 * score tiers all come from `salvageunion-reference`'s `searchRanking.ts`, the
 * same functions the ORM `search()` calls, never tiers re-implemented inline.
 * What differs is only the facts this matcher
 * has: with no per-field text it passes no description and no matched-field
 * count, so the ORM's `+10` description boost and `+5`-per-field refinement do
 * not apply. Neither is surfaced in the reference UI, which renders no match reasons.
 *
 * Those functions import nothing from the ORM, so the browser still never
 * loads the corpus.
 */

import type { SearchOptions, SearchResult } from 'salvageunion-reference'
import {
  matchSearchEntry,
  SEARCH_NAMES_IT,
  scoreSearchMatch,
  searchHaystack,
  searchKindQuery,
  searchNamesQuery,
  searchNamesTerm,
  searchNameWords,
  searchTermScore,
  searchTextHolds,
  tokenizeSearchQuery
} from 'salvageunion-reference'
import type { CompactSearchEntry } from './searchIndexTypes'

/** An entry's text as the kit's matcher reads it (`searchHaystack`), made once per entry. */
const haystacks = new WeakMap<CompactSearchEntry, string>()
function haystackOf(entry: CompactSearchEntry): string {
  const known = haystacks.get(entry)
  if (known !== undefined) return known
  const made = searchHaystack(entry.text)
  haystacks.set(entry, made)
  return made
}

/**
 * A hit on the compact index: the package's result, with what a pattern's row
 * says of itself (`CompactSearchEntry.pattern`), which no schema does.
 */
export type CompactSearchResult = SearchResult & {
  pattern?: CompactSearchEntry['pattern']
  /** Ranked as a rules term inside the query (`rankTermsInQuery`), not as naming it. */
  term?: true
}

/**
 * Search a compact index built by `searchIndexBuild.ts`. Same call/result
 * shape as `salvageunion-reference`'s `search()` (`SearchOptions` in,
 * `SearchResult[]` out) so it's a drop-in `searchFn` for
 * `useSearchCombobox`. `entity` on each result is a minimal stub
 * (`{ id, name, schemaName }`) — the only thing the reference site reads off it is
 * `getEntitySlug(entity)` (name-only), never the full entity shape.
 */
export function searchCompactIndex(
  index: readonly CompactSearchEntry[],
  options: SearchOptions
): CompactSearchResult[] {
  const { query, schemas: schemaFilter, limit } = options
  const parsed = tokenizeSearchQuery(query)
  if (!parsed) return []
  const { tokens } = parsed
  const schemasToSearch = schemaFilter ? new Set(schemaFilter) : null

  let results: CompactSearchResult[] = []
  /** Whether a result names the query, and the ones that hold it only inside a word of theirs. */
  let named = false
  const insideWord = new Set<string>()

  for (const entry of index) {
    if (schemasToSearch && !schemasToSearch.has(entry.schemaName)) continue

    const nameText = entry.name.toLowerCase()
    const haystack = haystackOf(entry)
    const { matches, usedTypo, inside } = matchSearchEntry(
      tokens,
      [...searchNameWords(nameText), ...searchNameWords(entry.alsoNamed?.toLowerCase() ?? '')],
      nameText,
      token => searchTextHolds(entry.text, haystack, token)
    )
    if (!matches) continue

    // A pattern is ranked as itself, never lifted by its host's kind; a rule
    // told inside a guide is a rule.
    const scoreAs = (name: string) =>
      scoreSearchMatch({
        ...parsed,
        nameText: name,
        usedTypo,
        ...(entry.pattern && !entry.rule ? {} : { schemaName: entry.schemaName }),
        ...(entry.embedded ? { embedded: true } : {})
      })
    const score = entry.alsoNamed
      ? Math.max(scoreAs(nameText), scoreAs(entry.alsoNamed.toLowerCase()))
      : scoreAs(nameText)

    if (inside) insideWord.add(entry.id)
    named ||= searchNamesQuery(score, usedTypo)
    results.push({
      schemaName: entry.schemaName,
      schemaTitle: entry.schemaTitle,
      // Minimal stub — see doc comment above. `as` is intentional/narrow: the
      // full RefEntity shape is never read by any reference consumer.
      entity: {
        id: entry.id,
        name: entry.name,
        schemaName: entry.schemaName
      } as SearchResult['entity'],
      entityId: entry.id,
      entityName: entry.name,
      matchedFields: [],
      matchScore: score,
      ...(entry.pattern ? { pattern: entry.pattern } : {})
    })
  }

  // "engineer class": the Engineer of the Classes listing, ranked as its name (r8 G1).
  const kind = searchKindQuery(parsed)
  if (kind && (!schemasToSearch || schemasToSearch.has(kind.schemaName))) {
    for (const hit of searchCompactIndex(index, {
      query: kind.query,
      schemas: [kind.schemaName]
    })) {
      const found = results.find(result => result.entityId === hit.entityId)
      if (found) found.matchScore = Math.max(found.matchScore, hit.matchScore)
      else results.push(hit)
    }
  }

  named ||= results.some(result => result.matchScore >= NAMES_IT)
  // "jury" is Jury Rig, never an injury; "saw", which nothing is named, is Chainsaw Arm.
  if (named) results = results.filter(result => !insideWord.has(result.entityId))

  // Nothing names the query: a rules term inside it leads (r7 E1).
  rankTermsInQuery(index, parsed, schemasToSearch, results, named)

  results.sort((a, b) => b.matchScore - a.matchScore)
  return limit && results.length > limit ? results.slice(0, limit) : results
}

/** The lowest literal name tier (`scoreSearchMatch`): a result at or over it names the query. */
const NAMES_IT = SEARCH_NAMES_IT

/**
 * Each guide, keyword or trait whose name the query holds among its words
 * (`searchNamesTerm`: "overheat" in "what happens when my mech overheats"),
 * added or lifted to its term score, the rarer term first.
 */
function rankTermsInQuery(
  index: readonly CompactSearchEntry[],
  parsed: NonNullable<ReturnType<typeof tokenizeSearchQuery>>,
  schemas: ReadonlySet<string> | null,
  results: CompactSearchResult[],
  named: boolean
): void {
  for (const entry of index) {
    if (schemas && !schemas.has(entry.schemaName)) continue
    if (entry.pattern && !entry.rule) continue
    // A table printed in another entry stays under it.
    if (entry.embedded) continue
    const nameText = entry.name.toLowerCase()
    if (!searchNamesTerm(parsed, nameText, entry.schemaName, named)) continue
    const share = index.filter(other => other.text.includes(nameText)).length / index.length
    const score = searchTermScore(entry.schemaName, share, nameText)
    const found = results.find(result => result.entityId === entry.id)
    if (found) {
      // One that names the query itself is no mere term in it: the floor holds under it.
      if (found.matchScore < NAMES_IT) found.term = true
      found.matchScore = Math.max(found.matchScore, score)
      continue
    }
    results.push({
      schemaName: entry.schemaName,
      schemaTitle: entry.schemaTitle,
      entity: {
        id: entry.id,
        name: entry.name,
        schemaName: entry.schemaName
      } as SearchResult['entity'],
      entityId: entry.id,
      entityName: entry.name,
      matchedFields: [],
      matchScore: score,
      ...(entry.pattern ? { pattern: entry.pattern } : {}),
      term: true
    })
  }
}

/** Under it a result matched the query in its words alone (a rules kind's boost at most). */
const RELEVANCE_FLOOR = 10

/**
 * The dropdown's relevance floor (SB6-28): once a result names the query, the
 * ones that only say it somewhere in their words are left out ("pinning" is
 * Pinning, never Retreat or Leviathan). With nothing named, every match stays:
 * the words are the only answer there is, under any rules term the query holds.
 */
export function aboveFloor<R extends { matchScore: number; term?: true }>(
  results: readonly R[]
): R[] {
  // A rules term inside the query leads, but names no more than its own word:
  // the prose that holds the rest of the query stays under it.
  const named = results.some(result => result.matchScore >= NAMES_IT && !result.term)
  return named ? results.filter(result => result.matchScore >= RELEVANCE_FLOOR) : [...results]
}
