/**
 * SplitFrame — a page of the Reference in the split view: `SplitPage`'s look
 * for a page that is static HTML and loads no element's script. The chapter's
 * colour runs across the header and down a side half, the name, its trail and
 * its citation on it with no cut-out; the page's acts stand in the header; and
 * the page itself is beside it on the cream page ground.
 *
 * One order at every width, the markup's: the name, the acts, the side half,
 * the tabs, the page. A phone reads it as one column, the side half on the colour under
 * the name.
 *
 * `spans` is an entity's page, whose own body holds what stands in the side
 * half (its numbers and its art, `CardPage`): the page runs under both halves
 * and `styles/split-frame.css` sets its tracks on them.
 */

import type { CSSProperties, ReactNode } from 'react'
import { foregroundOn } from '../../design/contrast'
import { cn } from '../../lib/cn'
import { ChapterBand } from '../atoms/ChapterBand'
import type { ChapterTone } from '../atoms/chapterBandColor'
import { CHAPTER_BAND_COLOR, kindPaint } from '../atoms/chapterBandColor'
import { USER_MADE_HATCH } from '../atoms/userMadeHatch'
import { pagePaint } from '../atoms/wallPaint'
import { sideNameSize } from './sideNameSize'

type SplitFrameProps = {
  /** The page's element: an entity's is its `article`. */
  as?: 'div' | 'article'
  tone?: ChapterTone
  /** The colour, when the page wears its own rather than its chapter's. */
  fill?: string | undefined
  /** The page's name, its one `h1`. */
  name: string
  /** The name as it is drawn, when more than its words stand there. */
  title?: ReactNode
  /** Under the name: where the book prints it. */
  cite?: ReactNode
  /** The page is a player's own making, and says so (ruleset §3.9). */
  userMade?: boolean
  /** What the page is, under its name: its stamps, a tagline, a lede. */
  facts?: ReactNode
  /** The page's acts, at the header's far end. */
  acts?: ReactNode
  /** The pages beside this one, over the page (`PageTabs`). */
  tabs?: ReactNode
  /** The side half's boxes: over the page on a narrow screen. */
  side?: ReactNode
  /** The side half's boxes are the page's tools (a listing's filters): under the tabs on a narrow screen. */
  tabsFirst?: boolean
  /** The side half's boxes when the page is read first: under it on a narrow screen. */
  aside?: ReactNode
  /** The page's own body holds its side half. */
  spans?: boolean
  className?: string
  children: ReactNode
}

export function SplitFrame({
  as: Root = 'div',
  tone = 'rules',
  fill,
  name,
  title,
  cite,
  userMade = false,
  facts,
  acts,
  tabs,
  side,
  tabsFirst = false,
  aside,
  spans = false,
  className,
  children
}: SplitFrameProps) {
  const band = kindPaint(fill ?? CHAPTER_BAND_COLOR[tone])
  const size = sideNameSize(name)
  const ground = foregroundOn(band, 'ink') === 'paper' ? 'ink' : 'paper'
  const paint = {
    ...pagePaint(band),
    ...(userMade ? { '--su-split-hatch': USER_MADE_HATCH } : {})
  } as CSSProperties
  const tabStrip = tabs && <div className="su-halves__tabs">{tabs}</div>
  return (
    <Root
      className={cn('su-halves', 'su-page-gutters', spans && 'su-halves--spans', className)}
      data-grain-on={ground}
      style={paint}
    >
      {/* Only what stands on the colour is on its ground: the page is paper, and so are the side's boxes. */}
      <div className="su-halves__head su-page-gutters" data-ground={ground}>
        <ChapterBand
          tone={tone}
          fill={fill}
          onBand
          userMade={userMade}
          cite={cite}
          {...(size ? { titleSize: size } : {})}
        >
          {title ?? name}
        </ChapterBand>
        {facts && <div className="su-halves__facts">{facts}</div>}
      </div>
      {acts && (
        <div className="su-halves__acts" data-ground={ground} data-print="hide">
          {acts}
        </div>
      )}
      {tabsFirst && tabStrip}
      {side && <div className="su-halves__side">{side}</div>}
      {!tabsFirst && tabStrip}
      <div className="su-halves__page">{children}</div>
      {aside && <div className="su-halves__side">{aside}</div>}
    </Root>
  )
}
