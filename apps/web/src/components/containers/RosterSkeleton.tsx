/**
 * RosterSkeleton — a `SkeletonFrame` composed as the Pilots/Mechs/Crawlers
 * grid while entityStore hydration is in flight.
 *
 * Mirrors the hydrated layout (the same grid shell, `.su-roster-skeleton`, and
 * the shared Compact ghost, `GhostRow`) so the swap to real content doesn't shift the
 * page. Columns 2–3 hide below `md`, matching the mobile single-column view.
 */

import type { CSSProperties } from 'react'
import { space } from '../../design/tokens'
import { containersCopy } from '../../messages/components-containers'
import { Ghost } from '../atoms/Ghost'
import { GhostRow, SkeletonFrame } from './Skeleton'

const COLUMN_HEAD = {
  marginBottom: space[12],
  display: 'flex',
  alignItems: 'center',
  minHeight: space[28]
} satisfies CSSProperties

const ROWS = { display: 'flex', flexDirection: 'column', gap: space[12] } satisfies CSSProperties

/** One list item of the shared Compact ghost (`Skeleton`'s 'row' shape). */
function SkeletonRow() {
  return (
    <li style={{ listStyle: 'none' }}>
      <GhostRow />
    </li>
  )
}

function SkeletonColumn({ hiddenOnMobile = false }: { hiddenOnMobile?: boolean }) {
  return (
    <section aria-hidden="true" className={hiddenOnMobile ? 'su-roster-skeleton-wide' : undefined}>
      <div style={COLUMN_HEAD}>
        <Ghost width="6rem" />
      </div>
      <ul style={ROWS}>
        <SkeletonRow />
        <SkeletonRow />
        <SkeletonRow />
      </ul>
    </section>
  )
}

type RosterSkeletonProps = {
  /** What is loading, for the status's name: "Loading <label>…". */
  label?: string
}

export function RosterSkeleton({ label = containersCopy('savedBuilds') }: RosterSkeletonProps) {
  return (
    <SkeletonFrame label={label}>
      <div className="su-grid su-roster-skeleton">
        <SkeletonColumn />
        <SkeletonColumn hiddenOnMobile />
        <SkeletonColumn hiddenOnMobile />
      </div>
    </SkeletonFrame>
  )
}
