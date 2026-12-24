import type { CSSProperties, ReactNode } from 'react'
import { borderWidth, font, fontSize, radius, space, themed, weight } from '../../design/tokens'
import { State } from './State'

type EmptyBlockProps = {
  /** Default 'block': a place with nothing in it, said once in its dashed box. */
  variant?: 'block'
  /** What is not here yet ("No Pilots yet"). */
  headline?: string
  /** What it is, or how to make one, under the headline. */
  body?: ReactNode
  /** The one way on (usually a primary Button). */
  action?: ReactNode
  className?: string
}

type EmptyLineProps = {
  /** 'inline': one plain line, for an empty list inside a section that names it. */
  variant: 'inline'
  headline?: never
  body: ReactNode
  /** The section's one act on it, under the line. */
  action?: ReactNode
  className?: string
}

type EmptyStateProps = EmptyBlockProps | EmptyLineProps

const BLOCK = {
  alignItems: 'flex-start',
  borderColor: themed.ink40,
  borderRadius: radius.card,
  borderStyle: 'dashed',
  borderWidth: borderWidth.chrome,
  color: 'currentcolor',
  display: 'flex',
  flexDirection: 'column',
  gap: space[16],
  padding: space[24],
  textAlign: 'left'
} satisfies CSSProperties

const WORDS = { display: 'flex', flexDirection: 'column', gap: space[6] } satisfies CSSProperties

const HEADLINE = {
  fontFamily: font.cond,
  fontSize: fontSize.readout,
  fontWeight: weight.extrabold,
  lineHeight: 1.2,
  margin: 0
} satisfies CSSProperties

const BODY = {
  fontFamily: font.body,
  fontSize: fontSize.body,
  lineHeight: 1.45,
  margin: 0
} satisfies CSSProperties

const LINE = {
  alignItems: 'flex-start',
  display: 'flex',
  flexDirection: 'column',
  gap: space[12]
} satisfies CSSProperties

/**
 * EmptyState — the one empty state (chrome K8), in two looks chosen by place,
 * its copy "No <things> yet":
 *
 * - a block (the default), where the page or its tab holds nothing: a dashed
 *   box (`dashed = fillable`) with what is missing, how to make one, and one
 *   act. It is the kit's `st-state` (`State`), in this look.
 * - 'inline', where a named section or a framed list does: one plain line.
 *
 * Both print in the ground's own ink. A search that matched nothing says
 * `NO_RESULTS` (`compositions/searchCopy`).
 */
export function EmptyState({
  variant = 'block',
  headline,
  body,
  action,
  className
}: EmptyStateProps) {
  if (variant === 'inline') {
    const line = (
      <p className={action ? undefined : className} style={BODY}>
        {body}
      </p>
    )
    if (!action) return line
    return (
      <div className={className} style={LINE}>
        {line}
        {action}
      </div>
    )
  }
  return (
    <State kind="empty" className={className} style={BLOCK} actions={action}>
      <div style={WORDS}>
        {headline && <p style={HEADLINE}>{headline}</p>}
        {body && <p style={BODY}>{body}</p>}
      </div>
    </State>
  )
}
