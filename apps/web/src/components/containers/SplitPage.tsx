/**
 * SplitPage — a page in the split view (Jrvs, Dec 23), the shape a unit's sheet
 * wears (`LiveSheet`): the section's colour across the header and down a side
 * half, the name on it; the tabs and the page's acts in the header; and beside
 * the side half the page, on the cream page ground. The side half stays in view and is
 * the same on every tab, so what stands there is not said again on the page.
 *
 * On a phone it is one column: the name and its facts, the acts, the tabs, the
 * page, then what the side half held, so the tabs are never a long scroll away.
 *
 * The kit's `st-campaign halves` lays it out (`styles/build/split.css` paints
 * it). It is the page's `<main>`: nothing around it is another.
 */

import type { CSSProperties, ReactNode } from 'react'
import { createElement, useCallback, useEffect, useState, useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'
import { assetDerivativeUrl } from 'salvageunion-reference/assetDerivatives'
import { foregroundOn } from '../../design/contrast'
import { cn } from '../../lib/cn'
import { useSplitBeside } from '../../lib/useSplitBeside'
import { ChapterBand } from '../atoms/ChapterBand'
import type { ChapterTone } from '../atoms/chapterBandColor'
import { CHAPTER_BAND_COLOR, kindPaint } from '../atoms/chapterBandColor'
import { USER_MADE_HATCH } from '../atoms/userMadeHatch'
import { assetSrcSetFor } from '../compositions/assetSrcSet'
import { sideNameSize } from './sideNameSize'

type SplitPageProps = {
  /** The section's colour. */
  tone: ChapterTone
  /** The page's name, its one `h1` unless `as` says otherwise. */
  name: string
  /** The name as it is drawn, when it holds a control beside its words. */
  title?: ReactNode
  titleId?: string | undefined
  /** The name's element: a paragraph where the page names itself in its `h1` (a wizard's step). */
  as?: 'h1' | 'p'
  /** What the page is, on the colour under its name: a few short lines, at every width. */
  facts?: ReactNode
  /** The side half's boxes. */
  side?: ReactNode
  /** The side half's last line, always at its foot (the tagline): beside the page only. */
  foot?: ReactNode
  /** What a screen reader calls the side half. */
  sideLabel: string
  tabs?: ReactNode
  /** The page is a player's own making, and says so: a hatched header (ruleset §3.9). */
  userMade?: boolean
  /** A painting over the page's head: its master's URL in the art bucket. */
  art?: string | undefined
  className?: string
  /** The page's acts, at the header's far end: one filled, the rest ink. */
  acts?: ReactNode
  /**
   * The page. A page that goes on after the side half's boxes where the two are
   * one column is a function: it places them itself (beside the page, nothing).
   */
  children: ReactNode | ((boxes: ReactNode) => ReactNode)
}

const never = () => () => undefined

/** The painting, bled to the page's edges; the page's ground stands under it until it loads. */
function SplitArt({ art }: { art: string }) {
  const srcSet = assetSrcSetFor(art)
  return (
    <img
      className="su-split-page__art"
      src={assetDerivativeUrl(art, 1760)}
      {...(srcSet ? { srcSet, sizes: '100vw' } : {})}
      alt=""
    />
  )
}

export function SplitPage({
  tone,
  name,
  title,
  titleId,
  as,
  facts,
  side,
  foot,
  sideLabel,
  tabs,
  acts,
  userMade = false,
  art,
  className,
  children
}: SplitPageProps) {
  useEffect(() => {
    void import('kithtown/kith/ui/campaign').catch(() => undefined)
  }, [])
  const beside = useSplitBeside()
  // The side's boxes are drawn once, into an element of their own, and that element
  // moves: turning a tablet closes no dialog in them and loses nothing typed.
  // A page rendered on the server, and its hydration, draw them in place.
  const [home] = useState(() => {
    if (typeof document === 'undefined') return null
    const element = document.createElement('div')
    element.className = 'su-split-page__boxes'
    return element
  })
  const drawn = useSyncExternalStore(
    never,
    () => true,
    () => false
  )
  const boxes = drawn ? home : null
  const stand = useCallback(
    (half: HTMLDivElement | null) => {
      if (boxes) half?.append(boxes)
    },
    [boxes]
  )
  const half = boxes ? <div className="su-split-page__boxes" ref={stand} /> : side
  const under = !beside && side ? half : null
  const size = sideNameSize(name)
  const band = kindPaint(CHAPTER_BAND_COLOR[tone])
  const paint = {
    '--tone-band': band,
    '--on-tone-band':
      foregroundOn(band, 'ink') === 'paper' ? 'var(--color-paper)' : 'var(--color-tone-ink)',
    ...(userMade ? { '--su-split-hatch': USER_MADE_HATCH } : {})
  } as CSSProperties
  return (
    <main
      className={cn(
        'su-split-page',
        'su-page-gutters',
        foot !== undefined && 'su-split-page--footed',
        className
      )}
      style={paint}
    >
      {createElement(
        'st-campaign',
        { class: cn('su-split', 'su-split-page__frame'), halves: true, 'rail-label': sideLabel },
        <div key="head" slot="head" className="su-split__head su-page-gutters">
          <ChapterBand
            tone={tone}
            onBand
            userMade={userMade}
            {...(size ? { titleSize: size } : {})}
            {...(as ? { as } : {})}
            {...(titleId ? { id: titleId } : {})}
            {...(title ? { titleLabel: name } : {})}
          >
            {title ?? name}
          </ChapterBand>
        </div>,
        // Beside the page the half stands from the first paint, filled or not yet.
        (facts || beside) && (
          <div key="rail" slot="rail" className="su-split-page__side">
            {facts && <div className="su-split-page__facts">{facts}</div>}
            {beside && side && half}
          </div>
        ),
        tabs && (
          <div key="tabs" slot="tabs">
            {tabs}
          </div>
        ),
        acts && (
          <div key="actions" slot="actions" className="su-split-page__acts">
            {acts}
          </div>
        ),
        <div key="page" className="su-split-page__page">
          {art && <SplitArt art={art} />}
          {typeof children === 'function' ? children(under) : children}
          {typeof children !== 'function' && under}
        </div>
      )}
      {foot && <div className="su-split-page__foot">{foot}</div>}
      {boxes && createPortal(side, boxes)}
    </main>
  )
}
