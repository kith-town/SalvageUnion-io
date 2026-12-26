import { cn } from '../../../lib/cn'
import { referenceEntityCopy } from '../../../messages/components-reference-entity'
import { Stat } from '../../atoms/Stat'
import type { StatItem } from '../../containers/statsBarTypes'
import { ChipLink, factRef, statTerm, TermChip } from '../../entity'

/**
 * PageStats — a Page's numbers in its coloured side: a paper tile a stat, two
 * to a row, its full name at the left and its number at the right, at every
 * width. A chassis, a System and a crawler draw the same tiles.
 *
 * A stat is a term (E27): hover or focus Peeks its glossary entry and a press
 * opens it, or, where the glossary has none (Cargo Capacity), a press opens
 * its meaning in the app's words.
 */

/** The names a tile says instead of its fact's short one. */
const TILE_LABELS: Record<string, string> = {
  damage: referenceEntityCopy('damage'),
  population: referenceEntityCopy('population'),
  'class-requires': referenceEntityCopy('requires'),
  'book-Slots Required': referenceEntityCopy('slots')
}

/** A reading longer than this is words, and takes the row. */
const WORDS = 10

export function PageStats({ stats, name }: { stats: readonly StatItem[]; name: string }) {
  if (stats.length === 0) return null
  return (
    <ul className="su-page-stats su-grid" aria-label={`${name} stats`}>
      {stats.map(stat => {
        const value = String(stat.value)
        const label = TILE_LABELS[stat.key] ?? stat.label
        const cell = <Stat label={label} value={stat.value ?? ''} className="su-page-stats__stat" />
        const ref = factRef(stat)
        const term = ref ? undefined : statTerm(stat)
        return (
          <li
            key={stat.key}
            className={cn(
              'su-page-stats__item',
              value.length > WORDS && 'su-page-stats__item--words'
            )}
            title={ref || term ? undefined : stat.hoverText}
          >
            {ref ? (
              <ChipLink tag={{ key: stat.key, name: label, param: value, ref }} linkable>
                {cell}
              </ChipLink>
            ) : term ? (
              <TermChip term={term} value={value}>
                {cell}
              </TermChip>
            ) : (
              cell
            )}
          </li>
        )
      })}
    </ul>
  )
}
