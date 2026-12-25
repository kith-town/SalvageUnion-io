import type { ReactNode } from 'react'
import { cn } from '../../lib/cn'
import { islandsCopy } from '../../messages/components-islands'
import type { BreadcrumbItem } from '../atoms/BreadcrumbTrail'
import { capsLabel } from '../atoms/capsLabel'
import type { ChapterTone } from '../atoms/chapterBandColor'
import type { PageTab } from '../index'
import { BreadcrumbTrail, ChapterBandTrail, PageTabs, SplitFrame } from '../index'

const TITLE_CAPS = capsLabel({ tracking: 'snug' })

/**
 * The page's header, drawn by the island so the view toggle can sit in
 * it: a listing's holds its name and the List | Catalog toggle alone
 * (ledger L10); the search, the facets and what is filtered stand in the side half. The island mounts with `createRoot`, outside the
 * layout's tree, so the band's trail comes as a prop rather than from
 * `ChapterBandTrail`.
 */
export type ListingBand = {
  /** The schema's plural name, the page's name. */
  title: string
  tone: ChapterTone
  /** The page's breadcrumbs, root-relative, the page itself last. */
  trail: BreadcrumbItem[]
  /** The chapter's listings, this one among them: the page's tabs. */
  tabs?: readonly PageTab[]
  /** What the List's short column names stand for (`SV`, Salvage Value). */
  columns?: readonly ListingColumnKey[]
}

type ListingColumnKey = { label: string; title: string }

/** The List's short column names in full, in the side half; a phone has no room to spare for them. */
function ListingColumns({ columns }: { columns: readonly ListingColumnKey[] }) {
  return (
    <section className="su-listing-key" aria-labelledby="listing-key">
      <h2 id="listing-key" className={cn('su-listing-key__title', TITLE_CAPS)}>
        {islandsCopy('theColumns')}
      </h2>
      <ul className="su-listing-key__list">
        {columns.map(({ label, title }) => (
          <li key={label}>
            <b>{label}</b> <span>{title}</span>
          </li>
        ))}
      </ul>
    </section>
  )
}

/**
 * With a band, the whole page in the split view: the view toggle its one act,
 * the filters in the side half, the listing beside them. A narrow screen has
 * the tabs right under the name, then the filters, on the page's own ground.
 * Without one, the listing alone, its whole rail heading it.
 */
export function ListingFrame({
  band,
  view,
  filters,
  children
}: {
  band: ListingBand | undefined
  /** The List | Catalog toggle, the header's one control. */
  view: ReactNode
  /** The search, the facets and what is filtered: the side half. */
  filters: ReactNode
  children: ReactNode
}) {
  if (!band) return children
  return (
    <ChapterBandTrail.Provider
      value={band.trail.length > 1 && <BreadcrumbTrail breadcrumbs={band.trail} placement="band" />}
    >
      <SplitFrame
        className="su-listing-page"
        name={band.title}
        tone={band.tone}
        acts={view}
        tabsFirst
        tabs={
          band.tabs &&
          band.tabs.length > 1 && <PageTabs label={islandsCopy('inThisChapter')} tabs={band.tabs} />
        }
        side={
          // The filters and their key stay beside the list as it scrolls.
          <div className="su-listing-page__side">
            {filters && <div className="su-listing-page__filters">{filters}</div>}
            {band.columns && band.columns.length > 0 && <ListingColumns columns={band.columns} />}
          </div>
        }
      >
        {children}
      </SplitFrame>
    </ChapterBandTrail.Provider>
  )
}
