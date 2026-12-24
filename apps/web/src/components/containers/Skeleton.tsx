import type { CSSProperties, ReactNode } from 'react'
import { useState } from 'react'
import { borderWidth, radius, space, themed } from '../../design/tokens'
import { Ghost } from '../atoms/Ghost'
import { ghostDelay } from './ghostDelay'
import { loadingCopy } from './loadingCopy'

const CARD = {
  overflow: 'hidden',
  borderRadius: radius.card,
  borderStyle: 'solid',
  borderWidth: borderWidth.pill,
  borderColor: themed.ink15,
  backgroundColor: themed.surface
} satisfies CSSProperties

const CARD_BAND = {
  display: 'flex',
  alignItems: 'center',
  gap: space[8],
  color: themed.ink,
  backgroundColor: themed.ink10,
  minHeight: '60px',
  padding: `${space[8]} ${space[12]}`
} satisfies CSSProperties

/** Compact's frame (`entity/forms/Compact`): a paper plate with a hairline edge. */
const ROW = {
  borderRadius: radius.card,
  borderStyle: 'solid',
  borderWidth: borderWidth.chrome,
  borderColor: themed.ink15,
  backgroundColor: themed.surface,
  padding: space[12]
} satisfies CSSProperties

const ROWS = {
  display: 'flex',
  flexDirection: 'column',
  gap: space[12],
  margin: 0,
  padding: 0,
  listStyle: 'none'
} satisfies CSSProperties

const CARD_BODY = { padding: space[8] } satisfies CSSProperties

type SkeletonShape = 'card' | 'rows'

type SkeletonProps = {
  /**
   * The form it stands in for: 'card' (default) the compact card; 'rows' a
   * list of `count` Compacts.
   */
  shape?: SkeletonShape
  /** 'rows' only: how many Compacts (default 3). */
  count?: number
  /** What is loading, for the status's name: `the crew` → "Loading the crew…". */
  label?: string
}

type SkeletonFrameProps = {
  /** What is loading, for the status's name: "Loading <label>…". */
  label?: string | undefined
  /** Beside another that says it: the bars alone, nothing said. */
  quiet?: boolean
  /** The frame's element: a list of ghosts is a `ul`. */
  as?: 'div' | 'ul'
  className?: string
  /** The frame the ghosts stand in for (its size, ground and edge). */
  style?: CSSProperties
  children: ReactNode
}

/**
 * The loading status every skeleton is: the announced name, and the one wait its
 * ghosts and their plates (`.su-ghost-plate`) come in after (`ghostDelay`). A
 * composed skeleton (`RosterSkeleton`, `SheetSkeleton`) lays its ghosts inside
 * it, so the wait and the words stay here (chrome K6).
 */
export function SkeletonFrame({
  label,
  quiet = false,
  as: As = 'div',
  className,
  style,
  children
}: SkeletonFrameProps) {
  const [delay] = useState(ghostDelay)
  return (
    <As
      {...(quiet ? { 'aria-hidden': true } : { role: 'status', 'aria-label': loadingCopy(label) })}
      data-ghosts=""
      className={className}
      style={{ ...style, '--st-ghost-delay': delay } as CSSProperties}
    >
      {children}
    </As>
  )
}

/** One Compact-shaped ghost plate, unannounced: the unit 'rows' (and
 * `RosterSkeleton`'s columns) are built from. */
export function GhostRow() {
  return (
    <div className="su-ghost-plate" style={ROW}>
      <Ghost heading lines={1} />
    </div>
  )
}

/** The side half's boxes on their way, on the page's colour. */
export function SideGhosts() {
  return (
    <SkeletonFrame quiet className="su-side-ghosts">
      <div className="su-side-ghosts__box su-ghost-plate">
        <Ghost heading lines={3} />
      </div>
      <div className="su-side-ghosts__box su-ghost-plate">
        <Ghost heading lines={2} />
      </div>
    </SkeletonFrame>
  )
}

function CardGhost() {
  return (
    <>
      <div style={CARD_BAND}>
        <Ghost width="40%" />
      </div>
      <div style={CARD_BODY}>
        <Ghost lines={3} />
      </div>
    </>
  )
}

/**
 * Skeleton — the loading placeholder for a shape known ahead (chrome K6).
 *
 * Mirrors the anatomy of the form it stands in for with **soft bars on
 * off-white**, so the loaded content drops in with **zero layout shift**: the
 * compact (medium) card's frame / band / body by default, or a list of Compacts.
 */
export function Skeleton({ shape = 'card', count = 3, label }: SkeletonProps) {
  if (shape === 'rows') {
    return (
      <SkeletonFrame as="ul" label={label} style={ROWS}>
        {Array.from({ length: count }, (_, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: identical placeholders with no identity of their own
          <li key={i}>
            <GhostRow />
          </li>
        ))}
      </SkeletonFrame>
    )
  }
  return (
    <SkeletonFrame label={label}>
      <div className="su-ghost-plate" style={CARD}>
        <CardGhost />
      </div>
    </SkeletonFrame>
  )
}
