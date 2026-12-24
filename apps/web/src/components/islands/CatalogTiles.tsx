import type { RefEntity } from 'salvageunion-reference'
import { getEntitySlug } from 'salvageunion-reference'
import { itemHref } from '../../lib/entityHref'
import { artUrlFor } from '../../lib/sourceCovers'
import { Entity } from '../index'

/**
 * The Catalog's opening row: four tiles at the page's measure (17rem tracks,
 * `pages.css`), one on a phone. Their art is the page's largest paint, so it
 * loads at once and first rather than lazily after layout.
 */
const OPENING_ROW = 4

/**
 * A catalog's tiles: the illustrated entries first, then the rest as short
 * text tiles in rows of their own, with no empty art place among them (E10).
 */
export function CatalogTiles({
  schemaId,
  items,
  omit,
  opening
}: {
  schemaId: string
  items: readonly RefEntity[]
  omit: readonly string[]
  /** The page's first tiles: their art loads at once. */
  opening: boolean
}) {
  const drawn = items.filter(item => artUrlFor(item))
  const plain = items.filter(item => !artUrlFor(item))
  return [drawn, plain].map(
    (tiles, at) =>
      tiles.length > 0 && (
        <ul
          key={at === 0 ? 'drawn' : 'plain'}
          className="su-listing__tiles"
          data-plain={at === 1 || undefined}
        >
          {tiles.map((item, index) => (
            <li key={item.id}>
              <Entity
                size="compact"
                layout="index"
                entity={item}
                mode={{ kind: 'link', href: itemHref(schemaId, getEntitySlug(item)) }}
                omit={omit}
                lead
                priority={opening && at === 0 && index < OPENING_ROW}
                artUrl={artUrlFor(item)}
              />
            </li>
          ))}
        </ul>
      )
  )
}
