/** The Game page's section layout: a column of `SlabSection`s, on its page and in its side half. */

import type { CSSProperties } from 'react'
import { tokens } from '../../components/index'

const { space } = tokens

/** The page's sections, stacked. */
export const HUB_MAIN = {
  display: 'flex',
  flexDirection: 'column',
  gap: space[24],
  minWidth: 0
} satisfies CSSProperties

/** A section's body: what it holds, 8px apart (its head is `SlabSection`'s 8px above). */
export const HUB_BODY = {
  display: 'flex',
  flexDirection: 'column',
  gap: space[8]
} satisfies CSSProperties

/**
 * A sidebar section's buttons, as its body: under the title, never on a line
 * above it (the strip wraps what does not fit over the cut-out).
 */
export const HUB_ACTIONS = {
  display: 'flex',
  flexWrap: 'wrap',
  gap: space[8]
} satisfies CSSProperties
