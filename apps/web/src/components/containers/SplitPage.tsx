/**
 * SplitPage — a page in the split view (Jrvs, Dec 23), the shape a unit's sheet
 * wears (`LiveSheet`): the section's colour across the header and down a side
 * half, the name on it; the tabs and the page's acts in the header; and beside
 * the side half the page, on white paper. The side half stays in view and is
 * the same on every tab, so what stands there is not said again on the page.
 *
 * On a phone it is one column: the name and its facts, the acts, the tabs, the
 * page, then what the side half held, so the tabs are never a long scroll away.
 *
 * The kit's `st-campaign halves` lays it out (`styles/build/split.css` paints
 * it). It is the page's `<main>`: nothing around it is another.
 */

import type { CSSProperties, ReactNode } from 'react'
import { createElement, useCallback, useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { foregroundOn } from '../../design/contrast'
import { cn } from '../../lib/cn'
import { useMediaQuery } from '../../lib/useMediaQuery'
import { ChapterBand } from '../atoms/ChapterBand'
import type { ChapterTone } from '../atoms/chapterBandColor'
import { CHAPTER_BAND_COLOR } from '../atoms/chapterBandColor'
import { sideNameSize } from './sideNameSize'

/** Where the kit's `st-campaign` sets the halves side by side. */
const BESIDE = '(width >= 60rem)' // design-tokens-ignore(raw-breakpoint): the kit's own step

type SplitPageProps = {
  /** The section's colour. */
  tone: ChapterTone
  /** The page's name, its one `h1`. */
  name: string
  /** The name as it is drawn, when it holds a control beside its words. */
  title?: ReactNode
  titleId?: string | undefined
  /** What the page is, on the colour under its name: a few short lines, at every width. */
  facts?: ReactNode
  /** The side half's boxes. */
  side?: ReactNode
  /** What a screen reader calls the side half. */
  sideLabel: string
  tabs?: ReactNode
  /** The page's acts, at the header's far end: one filled, the rest ink. */
  acts?: ReactNode
  children: ReactNode
}

export function SplitPage({
  tone,
  name,
  title,
  titleId,
  facts,
  side,
  sideLabel,
  tabs,
  acts,
  children
}: SplitPageProps) {
  useEffect(() => {
    void import('kithtown/kith/ui/campaign').catch(() => undefined)
  }, [])
  const beside = useMediaQuery(BESIDE)
  // The side's boxes are drawn once, into an element of their own, and that element
  // moves: turning a tablet closes no dialog in them and loses nothing typed.
  const [boxes] = useState(() => {
    const element = document.createElement('div')
    element.className = 'su-split-page__boxes'
    return element
  })
  const stand = useCallback((half: HTMLDivElement | null) => half?.append(boxes), [boxes])
  const size = sideNameSize(name)
  const band = CHAPTER_BAND_COLOR[tone]
  const paint = {
    '--tone-band': band,
    '--on-tone-band':
      foregroundOn(band, 'ink') === 'paper' ? 'var(--color-paper)' : 'var(--color-tone-ink)'
  } as CSSProperties
  return (
    <main className="su-split-page su-page-gutters" style={paint}>
      {createElement(
        'st-campaign',
        { class: cn('su-split', 'su-split-page__frame'), halves: true, 'rail-label': sideLabel },
        <div key="head" slot="head" className="su-split__head su-page-gutters">
          <ChapterBand
            tone={tone}
            onBand
            {...(size ? { titleSize: size } : {})}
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
            {beside && side && <div className="su-split-page__boxes" ref={stand} />}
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
          {children}
          {!beside && side && <div className="su-split-page__boxes" ref={stand} />}
        </div>
      )}
      {createPortal(side, boxes)}
    </main>
  )
}
