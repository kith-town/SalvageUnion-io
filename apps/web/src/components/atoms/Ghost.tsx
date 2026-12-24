import type { CSSProperties } from 'react'
import { createElement } from 'react'

type GhostProps = {
  /** How many lines of text it stands for (8 at most). */
  lines?: number
  /** A taller bar first, where a heading will be. */
  heading?: boolean
  /** How wide its bars are, where the words' own width is known. */
  width?: string
}

/**
 * Soft bars where words will be: the kit's `<st-ghost>`, drawn by its
 * stylesheet alone (`kithtown/ui/ghost.css`, in `entry.css`), so the app's
 * shell has them before any script. They keep their room at once and show after
 * half a second. `SkeletonFrame` says what is loading; the bars say nothing.
 */
export function Ghost({ lines = 1, heading = false, width }: GhostProps) {
  return createElement('st-ghost', {
    lines,
    heading: heading || undefined,
    'aria-hidden': true,
    style: width ? ({ '--st-ghost-width': width } as CSSProperties) : undefined
  })
}
