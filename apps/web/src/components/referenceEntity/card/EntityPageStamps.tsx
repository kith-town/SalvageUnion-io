import type { EntityRef } from 'salvageunion-reference'
import { referenceEntityCopy } from '../../../messages/components-reference-entity'
import { Chips, FactLine, relation, Tag } from '../../entity'
import { relationChips } from './abilityTreeRelations'
import type { EntityPageMeta } from './entityPage'
import { RANGE } from './entityPage'
import { labelChips } from './labelChips'
import { PageStats } from './PageStats'

/**
 * EntityPageStamps — what an entity Page's chapter band carries right of its
 * title (EDL E20) — an SRD route's and the app's detail dialog's
 * alike — as one `Chips` strip that wraps (C2), in the
 * class order (C2): the Legal Starting Pattern stamp or a player-made page's
 * dashed HOMEBREW stamp (a mark), then every chip
 * the entity carries (E17; the page body holds none): its stats under their
 * full names (Tech Level first; a
 * chassis's lead its page body instead) and its other facts, what it is built on
 * (a pattern's `CHASSIS | Mazona`, a relation) and what it is linked to (an
 * ability's `TREE | Leadership`), and last its cost in the
 * pointy box, every chip the same gap apart (the SRD page's "Build With This"
 * is the band's `action`, after them). An ability's level, the action type,
 * the range and the traits are words on a page, its quiet line (`FactLine`);
 * the app's dialog keeps them as chips. Never the kind (E9: the title says it to screen
 * readers). Every chip is at Full, the Page's own size (its action cards
 * keep their Compact strips), and what overflows to the
 * page's first row keeps its size. The same facts the card's own chips
 * show, resolved by `resolveEntityPageMeta` so the page cannot describe an
 * entity differently from its own card.
 *
 * From `sm` the strip fills from its bottom-right corner up: the cost takes
 * the corner and the earlier chips rise above it (`--su-fill`, `Chips`).
 */

type EntityPageStampsProps = {
  meta: EntityPageMeta
  /**
   * The Page's side says the action type, the range and the traits as one
   * quiet line, then its numbers as tiles, damage first (`PageStats`); the
   * app's dialog, whose strip fills its band, keeps them all chips.
   */
  line?: boolean
  /** Whose page it is: names the list of its numbers. */
  name?: string
  /** A pattern the book sanctions as a starting build: its stamp, the band's mark. */
  legalStartingPattern?: boolean
  /** What the entity is built on (a pattern's chassis): its relation chip, `CHASSIS | Mazona`. */
  parent?: { label: string; ref: EntityRef; href?: string } | undefined
  /**
   * A player made it (a saved pattern): the dashed HOMEBREW stamp, the band's
   * mark where a book pattern may wear Legal Starting Pattern (ruleset §3.9).
   */
  homebrew?: boolean
  /** A public player-made page's maker, by display name: `MADE BY | Ash` (r6 E11). */
  madeBy?: string | undefined
}

/** A Page's numbers, its damage first. */
function pageTiles(meta: EntityPageMeta) {
  const facts = meta.facts.filter(fact => fact.key !== RANGE)
  return [
    ...facts.filter(fact => fact.key === 'damage'),
    ...meta.stats,
    ...facts.filter(fact => fact.key !== 'damage')
  ]
}

export function EntityPageStamps({
  meta,
  line = false,
  name = '',
  legalStartingPattern = false,
  parent,
  homebrew = false,
  madeBy
}: EntityPageStampsProps) {
  const cost = meta.cost
    ? meta.cost.currency
      ? `${meta.cost.value} ${meta.cost.currency}`
      : meta.cost.value
    : undefined
  const tiles = line ? pageTiles(meta) : []
  return (
    <>
      {line && <FactLine parts={meta.line} linkable />}
      <PageStats stats={tiles} name={name} />
      {/* Its fill, gap and alignment are `.su-entity-stamps`'. */}
      <Chips
        className="su-entity-stamps"
        size="compact"
        linkable
        chips={{
          durations: line ? [] : meta.actionTypes,
          facts: line ? [] : [...meta.stats, ...meta.facts],
          tags: line ? [] : meta.tags,
          ...(cost ? { cost } : {})
        }}
        nodes={{
          relation: [
            parent && (
              <Tag
                key="parent"
                tag={relation('parent', parent.label, parent.ref.name, {
                  ref: parent.ref,
                  href: parent.href
                })}
                linkable
                size="compact"
                wrap
              />
            ),
            madeBy && (
              <Tag
                key="made-by"
                tag={relation('made-by', referenceEntityCopy('madeByLabel'), madeBy)}
                size="compact"
                wrap
              />
            ),
            ...relationChips(meta.relations, 'compact')
          ]
        }}
        marks={
          legalStartingPattern || homebrew
            ? labelChips(
                { seal: undefined, axisMarkers: [], legalStartingPattern, userMade: homebrew },
                'compact'
              )
            : undefined
        }
      />
    </>
  )
}
