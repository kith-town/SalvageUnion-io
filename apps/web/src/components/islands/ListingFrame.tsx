import type { ReactNode } from 'react'
import type { BreadcrumbItem } from '../atoms/BreadcrumbTrail'
import type { ChapterTone } from '../atoms/chapterBandColor'
import { BreadcrumbTrail, ChapterBandTrail, SplitFrame } from '../index'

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
  /** The colour when the listing wears its own rather than its chapter's (`listingBandFillFor`). */
  fill?: string
  /** The page's breadcrumbs, root-relative, the page itself last. */
  trail: BreadcrumbItem[]
}

/**
 * With a band, the whole page in the split view: the view toggle its one act,
 * the filters in the side half, the listing beside them.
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
        fill={band.fill}
        acts={view}
        side={filters && <div className="su-listing-page__filters">{filters}</div>}
      >
        {children}
      </SplitFrame>
    </ChapterBandTrail.Provider>
  )
}
