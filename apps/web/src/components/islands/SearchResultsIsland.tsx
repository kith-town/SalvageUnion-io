import type { CSSProperties, ReactNode } from 'react'
import { useMemo } from 'react'
import { getEntitySlug } from 'salvageunion-reference'
import { space } from '../../design/tokens'
import { SRD_CRUMB } from '../../lib/constants'
import { PROSE } from '../../lib/docPageStyles'
import { itemHref } from '../../lib/entityHref'
import { schemaPluralLabel } from '../../lib/schemaLabels'
import type { CompactSearchResult } from '../../lib/searchCompactIndex'
import { searchCompactIndex } from '../../lib/searchCompactIndex'
import { markAtContent, searchQuery } from '../../lib/searchHref'
import type { CompactSearchEntry } from '../../lib/searchIndexTypes'
import { useSearchIndex } from '../../lib/useSearchIndex'
import { compositionsCopy } from '../../messages/components-compositions'
import { islandsCopy } from '../../messages/components-islands'
import { pagesCopy } from '../../messages/reference-pages'
import { clientSwap } from '../../runtime/clientSwap'
import { Highlight } from '../atoms/Highlight'
import { InlineRef } from '../atoms/InlineRef'
import { HeroSearchStatic } from '../HeroSearch'
import type { ContentsRow, EntityFormModel, LedgerColumn, LedgerRow } from '../index'
import {
  BreadcrumbTrail,
  ChapterBandTrail,
  ContentsChapter,
  Ledger,
  Pending,
  SplitFrame,
  Stat
} from '../index'
import { DocumentLinks } from './DocumentLinks'
import { IslandErrorBoundary } from './IslandErrorBoundary'

/** Every match is listed up to here, as the search's own count stops (`useSearchCombobox`). */
const LIMIT = 200

/** A pattern's or a told rule's row groups under its kind, not its host's schema. */
const ROW_GROUPS: Record<string, string> = {
  Pattern: islandsCopy('patternsGroup'),
  Rule: islandsCopy('rulesGroup')
}

/** The kind a result is grouped under: its schema's plural, or a pattern's or rule's own. */
function groupOf(result: CompactSearchResult): string {
  if (!result.pattern) return schemaPluralLabel(result.schemaName)
  const kind = result.pattern.kind.split(' · ')[0] ?? result.pattern.kind
  return ROW_GROUPS[kind] ?? kind
}

/** The results by kind, the kinds in the order their best match ranks. */
export function groupResults(
  results: readonly CompactSearchResult[]
): { kind: string; results: CompactSearchResult[] }[] {
  const groups = new Map<string, CompactSearchResult[]>()
  for (const result of results) {
    const kind = groupOf(result)
    const group = groups.get(kind)
    if (group) group.push(result)
    else groups.set(kind, [result])
  }
  return [...groups].map(([kind, rows]) => ({ kind, results: rows }))
}

/** A result's page: a pattern's or rule's own, else its schema's item page. */
function hrefOf(result: CompactSearchResult): string {
  return result.pattern?.href ?? itemHref(result.schemaName, getEntitySlug(result.entity))
}

/**
 * The dropdown's columns (`SearchListbox`): how far, how hard, what it costs,
 * and a pattern's or a rule's own kind, where the group mixes hosts.
 */
const COLUMNS: readonly LedgerColumn[] = [
  { key: 'kind', label: compositionsCopy('kind'), kind: 'text' },
  {
    key: 'rng',
    label: compositionsCopy('range'),
    kind: 'text',
    phone: true
  },
  {
    key: 'dmg',
    label: compositionsCopy('damage'),
    kind: 'text',
    phone: true
  },
  { key: 'cost', label: compositionsCopy('cost'), kind: 'text' }
]

/** A fact's compact value (`Close/Medium`, `4 SP`), or nothing. */
function factOf(model: EntityFormModel, key: string): string {
  const fact = model.facts.find(entry => entry.key === key)
  return fact ? String(fact.shortValue ?? fact.value) : ''
}

/**
 * A result as the dropdown's line (r7 E2): its name, one line about it
 * across the row (ledger L5), its Tech Level and its reach.
 */
function rowOf(
  result: CompactSearchResult,
  model: EntityFormModel | undefined,
  query: string
): LedgerRow {
  const href = hrefOf(result)
  const name = (text: string) => <Highlight text={text} query={query} />
  if (!model) return { id: result.entityId, name: name(result.entityName), href, cells: [] }
  return {
    id: result.entityId,
    name: name(model.title),
    under: model.lead,
    entityRef: model.ref,
    href,
    stamp:
      model.techLevel != null ? (
        <Stat label={compositionsCopy('tl')} value={model.techLevel} size="mini" />
      ) : undefined,
    cells: [
      result.pattern?.kind ?? '',
      factOf(model, 'range'),
      factOf(model, 'damage'),
      model.cost ?? ''
    ]
  }
}

/** A result's link followed: its page focuses its content on arrival (`markAtContent`). */
function followed(event: React.MouseEvent): void {
  const href = (event.target as Element).closest?.('a[href]')?.getAttribute('href')
  if (href) markAtContent(href)
}

/** Visible to a screen reader alone: the group's name is its Ledger's tab. */
const SR_ONLY = 'su-sr-only'

const LINE = { ...PROSE, margin: 0 } satisfies CSSProperties

/** The count, then each kind's section, a page's block gap apart (the island is one block). */
const SECTIONS = {
  display: 'flex',
  flexDirection: 'column',
  gap: space[24]
} satisfies CSSProperties

/** The page's trail: it stands under the Reference. */
const TRAIL = [
  { name: SRD_CRUMB.name, url: '/reference/' },
  { name: pagesCopy('searchResults'), url: '/search/' }
]

const resultsId = (index: number) => `results-${index}`

/**
 * The page in the split view: the search, and how many of each kind it found,
 * stand in the side half; a kind goes to its results. A narrow screen has the
 * search alone there, so the results start right after.
 */
function SearchFrame({
  query,
  kinds = [],
  children
}: {
  query: string | undefined
  kinds?: ReturnType<typeof groupResults>
  children: ReactNode
}) {
  return (
    <ChapterBandTrail.Provider value={<BreadcrumbTrail breadcrumbs={TRAIL} placement="band" />}>
      <SplitFrame
        name={pagesCopy('searchResults')}
        className="su-search-results"
        side={
          <div className="su-search-side">
            <HeroSearchStatic query={query} shortcut="" />
            {kinds.length > 1 && (
              <ul className="su-search-side__kinds">
                {kinds.map((group, i) => (
                  <li key={group.kind}>
                    <a href={`#${resultsId(i)}`}>
                      <span>{group.kind}</span>
                      <b>{group.results.length}</b>
                    </a>
                  </li>
                ))}
              </ul>
            )}
          </div>
        }
      >
        <div style={SECTIONS}>{children}</div>
      </SplitFrame>
    </ChapterBandTrail.Provider>
  )
}

type SearchResultsIslandProps = {
  /** The address's search string; defaults to `location.search`. Tests pass their own. */
  search?: string
  /** The usual lookups, for the page with nothing searched for (`lib/tableLookups.ts`). */
  lookups?: { atTheTable: ContentsRow[]; browse: ContentsRow[] }
}

/**
 * The search page (`/search/?q=shield`, r5 E3): every result for the query,
 * up to the search's count, grouped by kind, each kind a section with its
 * count and its results as link Compacts. It runs the same build-time index
 * as the Union bar's search (`/search-index.json`), on this page alone.
 */
export function SearchResultsIsland({ search, lookups }: SearchResultsIslandProps = {}) {
  const query = searchQuery(search ?? (typeof window === 'undefined' ? '' : window.location.search))
  const { ready, index } = useSearchIndex({ defer: !query })
  const results = useMemo(
    () => (ready && query ? searchCompactIndex(index, { query, limit: LIMIT }) : []),
    [ready, index, query]
  )
  const models = useMemo(
    () => new Map<string, CompactSearchEntry['model']>(index.map(e => [e.id, e.model])),
    [index]
  )

  // What was searched for stays in a field of its own, to refine (RR6-02);
  // a phone's bar has no field, only its button.
  if (!query)
    return (
      <SearchFrame query={query}>
        {lookups && (
          <div className="su-grid su-search-lookups">
            <ContentsChapter
              id="at-the-table"
              title={pagesCopy('atTheTable')}
              tone="ink"
              rows={lookups.atTheTable}
            />
            <ContentsChapter
              id="browse"
              title={pagesCopy('browseTheReference')}
              tone="ink"
              rows={lookups.browse}
            />
          </div>
        )}
      </SearchFrame>
    )
  if (!ready)
    return (
      <SearchFrame query={query}>
        <Pending searching />
      </SearchFrame>
    )

  if (results.length === 0) {
    return (
      <SearchFrame query={query}>
        <p style={LINE}>
          {islandsCopy('nothingCloseTo', { query })}. {islandsCopy('searchNoneBrowse')}{' '}
          <InlineRef href="/reference/">{islandsCopy('searchNoneListings')}</InlineRef>{' '}
          {islandsCopy('searchNoneOr')}{' '}
          <InlineRef href="/rules/">{islandsCopy('searchNoneRules')}</InlineRef>.
        </p>
      </SearchFrame>
    )
  }

  const groups = groupResults(results)
  const count = `${results.length}${results.length >= LIMIT ? '+' : ''}`
  return (
    <IslandErrorBoundary>
      <SearchFrame query={query} kinds={groups}>
        <p style={LINE} aria-live="polite">
          {results.length === 1
            ? islandsCopy('oneResultFor', { query })
            : islandsCopy('resultsFor', { count, query })}
        </p>
        <DocumentLinks>
          {/* A result followed opens at its top, the next Tab in its content (r8 G3). */}
          <div onClickCapture={followed} style={SECTIONS}>
            {groups.map((group, i) => {
              const first = models.get(group.results[0]?.entityId ?? '')
              return (
                <section key={group.kind} aria-labelledby={resultsId(i)}>
                  <h2 id={resultsId(i)} className={SR_ONLY}>
                    {group.kind}
                  </h2>
                  <Ledger
                    reading
                    label={group.kind}
                    nameLabel={group.kind}
                    tone={first?.tone ?? 'ink'}
                    count={group.results.length}
                    columns={COLUMNS}
                    rows={group.results.map(result =>
                      rowOf(result, models.get(result.entityId), query)
                    )}
                  />
                </section>
              )
            })}
          </div>
        </DocumentLinks>
      </SearchFrame>
    </IslandErrorBoundary>
  )
}

/** The island as Astro hydrates it (`clientSwap`), over its server-rendered stand-in. */
export const SearchResultsIslandClient = clientSwap('SearchResultsIsland', SearchResultsIsland)
