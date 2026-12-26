/**
 * A chapter's own page (`/pilots/`, `/mechs/`, `/union-crawler/`,
 * `/wasteland/`, `/rules/`): the chapter's band in its colour, with the
 * tagline every landing page says, then every listing the chapter gathers
 * (`lib/chapters.ts`) as a section of the Contents: the listing first, then
 * each of its entries. The area rail's chapters land here. Server-rendered
 * and static: every row is a plain link.
 */

import type { CSSProperties } from 'react'
import type { RefEntity } from 'salvageunion-reference'
import {
  bookName,
  getEntitySlug,
  getTechLevel,
  getTechLevelNumber,
  getTree,
  nameToSlug,
  toEntityModel
} from 'salvageunion-reference'
import type { ContentsGroup, ContentsRow } from '../../components/index'
import {
  BreadcrumbTrail,
  ChapterBandTrail,
  ContentsChapter,
  InlineRef,
  NeighbourRow,
  SplitFrame
} from '../../components/index'
import { indexLeadStat } from '../../components/islands/indexColumns.model'
import { PageSections } from '../../components/PageSections'
import { Tagline } from '../../components/Tagline'
import type { SrdChapter } from '../../lib/chapters'
import { buildChapters } from '../../lib/chapters'
import { SITE_URL, SRD_CRUMB, WEBSITE } from '../../lib/constants'
import { itemHref, schemaHref } from '../../lib/entityHref'
import { chapterDescription } from '../../lib/listingDescriptions'
import { listingPages, MAIN_BOOK } from '../../lib/listingEntries'
import type { TechLevel } from '../../lib/listingGroups'
import { groupEntities, resolveGroupBy } from '../../lib/listingGroups'
import { pageTitle } from '../../lib/pageTitle'
import { pagesCopy } from '../../messages/reference-pages'
import type { PageModule, PageResult } from '../types'
import '../../lib/gameData'

/** The page's blocks: a note, the listings, Previous and Next. */
const BLOCKS = {
  display: 'flex',
  flexDirection: 'column',
  gap: 'var(--space-24)'
} satisfies CSSProperties
const NOTE = { margin: 0 } satisfies CSSProperties

/** A big list breaks up under sub-heads (more than this many rows). */
const GROUP_FROM = 24

/**
 * The listings read in the book's order, never by name: the guides are its
 * chapters, the distances its range bands (Close, Medium, Long, Far), as their
 * own listings run (r5 E6).
 */
const IN_BOOK_ORDER = new Set(['guides', 'distances'])

/** Where an entry is printed, the Workshop Manual's page alone, another book's under its name. */
function printedPage(entity: RefEntity): { page?: string } {
  const { source, page } = toEntityModel(entity).cite.printings[0] ?? {}
  if (page === undefined) return {}
  const book = source ? bookName(source) : ''
  return { page: book === MAIN_BOOK || !book ? `p.${page}` : `${book} p.${page}` }
}

/** The Mediator's only kinds with a Tech Level: their rows say it before their stat. */
const LEVELLED_FOES = new Set(['drones', 'vehicles'])

/**
 * A listing's entries by name, under sub-heads where the list is big: the
 * listing page's own groups (tech level in the book's order, tree, kind, bay;
 * `listingGroups.ts`), else by first letter. Its title links the listing.
 */
function listingGroups(schemaId: string, paged: boolean): ContentsGroup[] {
  const items = listingPages(schemaId)
  // One stat a name, the listing's own first measure (`indexLeadStat`), and a foe's Tech Level.
  const statOf = indexLeadStat(schemaId, items)
  const levelled = LEVELLED_FOES.has(schemaId)
  const row = (entity: RefEntity): ContentsRow => {
    const level = levelled ? getTechLevelNumber(entity) : undefined
    const stat =
      [level == null ? undefined : `${pagesCopy('tl')} ${level}`, statOf(entity)]
        .filter(Boolean)
        .join(' · ') || undefined
    return {
      label: entity.name,
      href: itemHref(schemaId, getEntitySlug(entity)),
      ...(stat !== undefined ? { stat } : {}),
      ...(paged && stat === undefined ? printedPage(entity) : {})
    }
  }
  const byName = (list: RefEntity[]) =>
    [...list].sort((a, b) => a.name.localeCompare(b.name)).map(row)
  // A short list whose every entry has a tech level (the crawler's own) runs
  // in tech-level order, as the book sets it.
  const byLevel = (list: RefEntity[]) =>
    [...list]
      .sort(
        (a, b) =>
          (getTechLevelNumber(a) ?? 0) - (getTechLevelNumber(b) ?? 0) ||
          a.name.localeCompare(b.name)
      )
      .map(row)
  // A tree is learned in level order; its Legendary abilities come last.
  const byTier = (list: RefEntity[]) => {
    const tier = (entity: RefEntity) => Number(toEntityModel(entity).tier) || 9
    return [...list].sort((a, b) => tier(a) - tier(b) || a.name.localeCompare(b.name)).map(row)
  }
  if (IN_BOOK_ORDER.has(schemaId)) return [{ label: '', rows: items.map(row) }]
  if (items.length <= GROUP_FROM) {
    const levelled = items.every(entity => getTechLevelNumber(entity) != null)
    return [{ label: '', rows: levelled ? byLevel(items) : byName(items) }]
  }
  const trees = [...new Set(items.map(getTree).filter((t): t is string => typeof t === 'string'))]
  const levels = [...new Set(items.map(getTechLevel).filter(tl => tl != null))] as TechLevel[]
  const groupBy = resolveGroupBy(items, trees, levels, schemaId)
  if (groupBy !== 'none') {
    return groupEntities(items, groupBy).map(group => ({
      label: group.label ?? '',
      id: `${schemaId}-${nameToSlug(group.label ?? '')}`,
      rows: groupBy === 'tree' ? byTier(group.items) : byName(group.items)
    }))
  }
  const letters = new Map<string, RefEntity[]>()
  for (const entity of items) {
    const letter = entity.name.charAt(0).toUpperCase()
    letters.set(letter, [...(letters.get(letter) ?? []), entity])
  }
  return [...letters.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([label, list]) => ({ label, rows: byName(list) }))
}

/** A listing's rows for its Contents section: plain, or under sub-heads. */
function chapterRows(
  schemaId: string,
  paged: boolean
): { rows: ContentsRow[]; groups?: ContentsGroup[] } {
  const groups = listingGroups(schemaId, paged)
  const [only] = groups
  return groups.length === 1 && only && only.label === ''
    ? { rows: only.rows }
    : { rows: [], groups }
}

/** The runs the page's contents link: trees, Tech Levels and kinds, never letters (they have no `id`). */
function groupParts(groups: ContentsGroup[] | undefined) {
  const parts = (groups ?? []).flatMap(({ id, label }) => (id && label ? [{ id, label }] : []))
  return parts.length > 0 ? { parts } : {}
}

/** A chapter's Previous and Next in the Contents' order, as an entity's in its listing. */
function chapterNeighbours(chapters: readonly SrdChapter[], at: number) {
  const link = (chapter: SrdChapter | undefined) =>
    chapter ? [{ name: chapter.title, href: chapter.href }] : []
  return [
    { label: pagesCopy('previousGuide'), entities: [], links: link(chapters[at - 1]), back: true },
    { label: pagesCopy('nextGuide'), entities: [], links: link(chapters[at + 1]), end: true }
  ]
}

function chapterPage(chapterId: string): PageResult {
  const chapters = buildChapters()
  const at = chapters.findIndex(c => c.id === chapterId)
  const chapter = chapters[at] as SrdChapter
  const title = pageTitle(chapter.title)
  const description = chapterDescription(chapterId)
  const url = `${SITE_URL}${chapter.href}`
  const trail = [
    { name: SRD_CRUMB.name, url: '/reference/' },
    { name: chapter.title, url: chapter.href }
  ]

  // The rules are looked up in the book, so each of their rows says its page.
  // A book is on no page but its own.
  const paged = (schemaId: string) => chapterId === 'rules-reference' && schemaId !== 'sources'
  const listed = chapter.rows.map(row => ({
    ...row,
    list: chapterRows(row.schemaId, paged(row.schemaId))
  }))
  const small = listed.filter(row => !row.list.groups)
  const big = listed.filter(row => row.list.groups)

  return {
    meta: {
      title,
      description,
      canonical: url,
      preloadScriptFont: true,
      structuredData: {
        '@context': 'https://schema.org',
        '@type': 'CollectionPage',
        name: title,
        description,
        url,
        isPartOf: WEBSITE
      },
      breadcrumbs: [SRD_CRUMB, { name: chapter.title, url }]
    },
    children: (
      <ChapterBandTrail.Provider value={<BreadcrumbTrail breadcrumbs={trail} placement="band" />}>
        <SplitFrame
          name={chapter.title}
          tone={chapter.tone}
          side={
            <>
              <PageSections
                sections={[...small, ...big].map(row => ({
                  id: row.schemaId,
                  label: row.label,
                  ...groupParts(row.list.groups)
                }))}
              />
              <Tagline />
            </>
          }
        >
          <div style={BLOCKS}>
            {chapter.id === 'denizens' && (
              <p style={NOTE}>
                {pagesCopy('denizensLevels')}{' '}
                <InlineRef href={schemaHref('chassis')}>{pagesCopy('chassisLink')}</InlineRef>.
              </p>
            )}
            {/* The short lists first, the big ones under them: each section's
              rows run down the page's columns under its own heading, so no
              list is parted from it (`.su-chapter-flow`). */}
            <div className="su-chapter-flow">
              {[...small, ...big].map(row => (
                <ContentsChapter
                  key={row.schemaId}
                  id={row.schemaId}
                  title={row.label}
                  tone={chapter.tone}
                  href={row.href}
                  {...row.list}
                />
              ))}
            </div>
            <NeighbourRow neighbours={chapterNeighbours(chapters, at)} />
          </div>
        </SplitFrame>
      </ChapterBandTrail.Provider>
    )
  }
}

/** One page module per chapter, each a fixed route its shell names. */
const chapterModule = (id: string, path: string): PageModule => ({
  pattern: `/${path}`,
  page: () => chapterPage(id)
})

export const pilotBayPage = chapterModule('pilot-bay', 'pilots')
export const mechWorkshopPage = chapterModule('mech-workshop', 'mechs')
export const unionCrawlerPage = chapterModule('union-crawler', 'union-crawler')
export const denizensPage = chapterModule('denizens', 'wasteland')
export const rulesReferencePage = chapterModule('rules-reference', 'rules')
