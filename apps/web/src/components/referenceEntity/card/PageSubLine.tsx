import type { ReactNode } from 'react'
import type { ChipSet } from '../../entity'
import { Chips } from '../../entity'

const NO_CHIPS: ChipSet = { durations: [], facts: [], tags: [] }

/**
 * What leads a page's prose column: any `subtitleExtra`, then a "Suggested"
 * stamp. The page's chips are its chapter band's (`resolveEntityPageMeta`).
 */
export function PageSubLine({
  extra,
  children
}: {
  extra: ReactNode
  /** The leading stamp ("Suggested"). */
  children: ReactNode
}) {
  return (
    <>
      {extra}
      <Chips
        chips={NO_CHIPS}
        size="compact"
        marks={children}
        align="end"
        className="su-entity-page__tags"
      />
    </>
  )
}
