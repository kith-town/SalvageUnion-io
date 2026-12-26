/**
 * Facts — written fields as a description list, a small caps label over each
 * value (ruleset §3.7, its list form). A field with nothing written is left
 * out (R11). The one list a sheet's written words take: a group's fields, a
 * masthead's traits, a Storage Bay's Scrap board.
 *
 * Prose — a long text kept to a few lines, the rest one press away: a quiet
 * underlined word opens it (`MoreButton`).
 */

import type { CSSProperties, ReactNode } from 'react'
import { useEffect, useRef, useState } from 'react'
import { cn } from '../../lib/cn'
import { atomsCopy } from '../../messages/components-atoms'
import type { CSSVarStyle } from '../../styles/cssVars'
import { capsLabel } from './capsLabel'

/** A caps label: the condensed face in capitals (ruleset §3.12). */
const CAPS = capsLabel({ weight: 'inherit', tracking: 'inherit' })

export type Fact = {
  key: string
  label: ReactNode
  value: ReactNode
  /** Takes the list's whole width (a paragraph). */
  wide?: boolean
  /** Nothing in it yet: drawn quiet, never left out (a Scrap count of 0). */
  empty?: boolean
  /** Its own paint (`--tl`, a Tech Level's swatch). */
  style?: CSSProperties | CSSVarStyle
}

type FactsProps = {
  facts: readonly (Fact | false | null | undefined)[]
  /** The list's class: `su-dash-facts` (a group's fields) unless it is another list. */
  className?: string
  /** Each field's class: `su-dash-fact` unless the list names its own. */
  itemClassName?: string
  /** The labels in capitals (the default), or as they are written: a review's rows. */
  caps?: boolean
  /** Names the list for assistive tech: "Scrap by Tech Level". */
  label?: string
}

export function Facts({
  facts,
  className,
  itemClassName = 'su-dash-fact',
  caps = true,
  label
}: FactsProps) {
  const shown = facts.filter(
    (fact): fact is Fact =>
      !!fact && fact.value !== '' && fact.value !== null && fact.value !== undefined
  )
  if (shown.length === 0) return null
  return (
    <dl className={className ?? cn('su-grid', 'su-dash-facts')} aria-label={label}>
      {shown.map(fact => (
        <div
          key={fact.key}
          className={cn(itemClassName, fact.wide && 'su-dash-fact--wide')}
          data-empty={fact.empty ? '' : undefined}
          style={fact.style as CSSProperties | undefined}
        >
          <dt className={caps ? CAPS : undefined}>{fact.label}</dt>
          <dd>{fact.value}</dd>
        </div>
      ))}
    </dl>
  )
}

/** The word that opens the rest of a text in place. */
export function MoreButton({
  open,
  label,
  onClick,
  children
}: {
  /** Whether it is open; absent, the press goes somewhere instead. */
  open?: boolean | undefined
  /** What it opens, said whole for a screen reader. */
  label?: string | undefined
  onClick: () => void
  children: ReactNode
}) {
  return (
    <button
      type="button"
      className={cn('su-dash-more', CAPS)}
      aria-expanded={open}
      aria-label={label}
      onClick={onClick}
    >
      {children}
    </button>
  )
}

/** A long text at a few lines, the rest one press away. */
export function Prose({
  text,
  lines = 4,
  children,
  onMore
}: {
  /** The text, a paragraph a blank line. */
  text?: string | undefined
  /** How many lines show before "More"; `'all'` shows the whole text. */
  lines?: number | 'all'
  /** In place of `text`: prose already set (`TraitProse`). */
  children?: ReactNode
  /** More goes where the text reads whole (a sheet's Story), in place of opening here. */
  onMore?: (() => void) | undefined
}) {
  const [open, setOpen] = useState(false)
  const [clipped, setClipped] = useState(false)
  const ref = useRef<HTMLDivElement | null>(null)
  // Only a text that overflows its lines offers "More"; a turned phone asks again.
  // biome-ignore lint/correctness/useExhaustiveDependencies: re-measured when the text or the fold changes
  useEffect(() => {
    const node = ref.current
    if (!node || open || lines === 'all') return
    const measure = () => setClipped(node.scrollHeight > node.clientHeight + 1)
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(measure)
    observer.observe(node)
    return () => observer.disconnect()
  }, [text, open, lines])
  const paragraphs = (text ?? '').split(/\n\s*\n/).filter(part => part.trim() !== '')
  if (!children && paragraphs.length === 0) return null
  return (
    <>
      <div
        ref={ref}
        className="su-dash-prose"
        data-clamp={open || lines === 'all' ? undefined : ''}
        style={lines === 'all' ? undefined : ({ '--lines': lines } as CSSVarStyle)}
      >
        {children ?? paragraphs.map(part => <p key={part}>{part}</p>)}
      </div>
      {(clipped || open) && (
        <MoreButton open={onMore ? undefined : open} onClick={onMore ?? (() => setOpen(!open))}>
          {atomsCopy(open ? 'less' : 'more')}
        </MoreButton>
      )}
    </>
  )
}
