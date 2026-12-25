import type { ReactNode } from 'react'
import { nameToSlug } from 'salvageunion-reference'
import { SplitFrame } from '../components/index'
import { PageSections } from '../components/PageSections'
import { docMeasure } from '../lib/docPageStyles'

/**
 * DocPage — the frame every plain document page wears (`/about`, `/api`,
 * `/changelog`, `/bot` and its two policies): the split view (`SplitFrame`),
 * its sections named in the side half, its text a reading column on the page.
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
  /** The page's controls, in its header. */
  controls?: ReactNode
  /** What stands in the side half, in place of the contents; on a narrow screen it follows the page. */
  sidebar?: ReactNode
  /** The page's section titles, as its `h2`s read: "On this page" in the side half on a wide screen. */
  contents?: readonly string[]
  /** The band's hatch for players' own things (ruleset §3.9): `/homebrew`. */
  userMade?: boolean
  children: ReactNode
}) {
  return (
    <SplitFrame
      name={title}
      userMade={userMade}
      fill={fill}
      acts={controls}
      aside={sidebar}
      side={
        contents && contents.length > 1 ? (
          // Each heading's own id is its words as a slug (`headingAnchors`).
          <PageSections sections={contents.map(label => ({ id: nameToSlug(label), label }))} />
        ) : null
      }
    >
      <div className="su-doc-page" style={docMeasure(measure, gap)}>
        {children}
      </div>
    </SplitFrame>
  )
}
