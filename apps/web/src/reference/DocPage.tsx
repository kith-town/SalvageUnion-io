import type { ReactNode } from 'react'
import { nameToSlug } from 'salvageunion-reference'
import { ChapterBand, capsLabel } from '../components/index'
import { cn } from '../lib/cn'
import { DOC_PAGE, docMeasure } from '../lib/docPageStyles'
import { PAGE_MEASURE } from '../lib/pageMeasure'
import { componentsCopy } from '../messages/components'

/**
 * A document's sections beside it on a wide screen, so its reading column
 * never stands beside bare paper: each links to its heading's own id (its
 * words as a slug, `headingAnchors`), in a guide rail's dress. A narrow
 * screen has the page's contents button (`PageJump`), so the rail is not
 * drawn there.
 */
function DocContents({ sections }: { sections: readonly string[] }) {
  return (
    <nav className="su-doc-page__contents" aria-label={componentsCopy('onThisPage')}>
      <p className={cn('su-guide__toc-title', capsLabel())} aria-hidden="true">
        {componentsCopy('onThisPage')}
      </p>
      <ul className="su-guide__toc">
        {sections.map(label => (
          <li key={label}>
            <a className="su-guide__toc-link" href={`#${nameToSlug(label)}`}>
              {label}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  )
}

/**
 * DocPage — the frame every plain document page wears (`/about`, `/api`,
 * `/changelog`, `/bot` and its two policies): the page column, its
 * `ChapterBand` title, then the body on the one page measure the band shares
 * (`.su-page-body`), its text in a reading column from the same gutter.
 */
export function DocPage({
  title,
  measure,
  gap,
  fill,
  controls,
  sidebar,
  contents,
  userMade = false,
  children
}: {
  title: string
  /** The reading column's width, left-aligned on the page's gutter; `full`, the page's measure. */
  measure: '48rem' | '64rem' | 'full'
  /** The gap between the body's blocks. */
  gap: string
  /** The band's colour, in place of the Reference's (the Discord page's blurple). */
  fill?: string
  /** The page's controls on its band, filling the title's line (`asideAt="controls"`). */
  controls?: ReactNode
  /** A column beside the reading column on a wide screen (`.su-doc-page__grid`), after it on a narrow one. */
  sidebar?: ReactNode
  /** The page's section titles, as its `h2`s read: "On this page" in the sidebar on a wide screen. */
  contents?: readonly string[]
  /** The band's hatch for players' own things (ruleset §3.9): `/homebrew`. */
  userMade?: boolean
  children: ReactNode
}) {
  const side =
    sidebar ?? (contents && contents.length > 1 ? <DocContents sections={contents} /> : null)
  return (
    <div style={DOC_PAGE}>
      <ChapterBand
        measure={PAGE_MEASURE}
        userMade={userMade}
        {...(fill ? { fill } : {})}
        {...(controls ? { aside: controls, asideAt: 'controls' as const } : {})}
      >
        {title}
      </ChapterBand>
      <div className="su-page-body su-doc-page">
        {side ? (
          <div className="su-doc-page__grid">
            <div style={docMeasure(measure, gap)}>{children}</div>
            <aside className="su-doc-page__sidebar">{side}</aside>
          </div>
        ) : (
          <div style={docMeasure(measure, gap)}>{children}</div>
        )}
      </div>
    </div>
  )
}
