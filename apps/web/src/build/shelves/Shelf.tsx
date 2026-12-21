/**
 * Shelf — one kind of thing you keep (Shelves): the section stamp
 * with its count beside it, a dashed rule running to the shelf's "+ New…"
 * control, a line saying what the shelf is for where it needs one, and the
 * items, or the shared empty state saying there are none.
 *
 * The region is named by its stamp, so "Pilots" is both what a reader sees and
 * what a screen reader lands on.
 */

import type { CSSProperties, ReactNode } from 'react'
import { EmptyState, SlabSection, Text, tokens } from '../../components/index'

/** Its note sits close over its items. */
const BODY = {
  display: 'flex',
  flexDirection: 'column',
  gap: tokens.space[4]
} satisfies CSSProperties

const LIST = {
  display: 'flex',
  flexDirection: 'column',
  gap: tokens.space[12],
  listStyle: 'none',
  margin: 0,
  padding: 0
} satisfies CSSProperties

type ShelfProps = {
  /** The stamp, and the region's name: "Pilots". */
  title: string
  /** Its id, for `aria-labelledby`. */
  id: string
  /** Beside the stamp: a qualifier ("Yours"), never a tally of the shelf. */
  aside?: ReactNode
  /** At the rule's end: the shelf's "+ New…" control. */
  action?: ReactNode
  /** What the shelf is for, under the stamp. */
  note?: ReactNode
  /** Shown when there are no items. */
  empty: ReactNode
  /** The items, each an `li`. */
  children?: ReactNode
  /** Whether there are none to list. */
  isEmpty: boolean
}

export function Shelf({ title, id, aside, action, note, empty, children, isEmpty }: ShelfProps) {
  return (
    <SlabSection
      as="h2"
      id={id}
      title={title}
      count={aside}
      countAt="label"
      actions={action}
      bodyStyle={BODY}
      // A shelf's cards are rows under its strip.
      rows
    >
      {note && <Text variant="hint">{note}</Text>}
      {isEmpty ? <EmptyState variant="quiet" body={empty} /> : <ul style={LIST}>{children}</ul>}
    </SlabSection>
  )
}
