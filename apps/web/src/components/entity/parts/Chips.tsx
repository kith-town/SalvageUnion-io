import type { ReactNode } from 'react'
import { cloneElement, Fragment, isValidElement } from 'react'
import { splitStatLine } from 'salvageunion-reference'
import { cn } from '../../../lib/cn'
import type { CSSVarStyle } from '../../../styles/cssVars'
import type { Size } from '../../../styles/sizing'
import { ActivationCost } from '../../atoms/ActivationCost'
import { Stat } from '../../atoms/Stat'
import { shortActionType } from './actionStamps'
import type { ChipClass, ChipSet } from './chipSet'
import { CHIP_CLASSES, costCell, RANK_KEY } from './chipSet'
import { Facts } from './Facts'
import { actionTypeRef, costRef } from './factRefs'
import { ChipLink, Tags } from './Tags'
import type { TagItem } from './tagItems'

/**
 * CHIPS — every chip strip (C2): a Mini's, a Compact's
 * or a contentful's head, a Page's band, an index Compact's, a TitledBox's or Slab's summary.
 * ONE group (E17), in THE class order (C2): the host's marks (a note,
 * HOMEBREW, Suggested), the rank (`TL | 2`), the measures in the stat order
 * (`SLOTS | 1`, `SP | 12`), the economy (the action type, "Turn Action", then
 * the action's facts, `RNG | L`, `DMG | 4 SP`), the traits (`[Hot | 2]`,
 * linking to their entry where `linkable`), the relations (`PILOT |
 * Bonesaw`, C11), each the horizontal `Stat` cell, then the cost in the
 * book's pointy box (`CostBox`), the last read chip. The host's slots follow
 * it (C8): the state, the uses, the "⋯" menu. A form drops classes, never
 * reorders them.
 *
 * Each class is a LANE (`.su-chip-lane`, `data-chip-class`): `display:
 * contents` in a strip, so every chip is one flex item, the same gap from its
 * neighbours, groups included. A lane carries how many
 * chips follow it (`--su-lane-end`), so a strip that fills from its
 * bottom-right corner orders its chips from the end (`--su-fill`). The group
 * wraps; it never clips a chip (C5).
 *
 * One look on every band: an action's chips on the ink banner are the same
 * plates, size and cost box as an entity's on its tone band. There (the
 * frame's `data-ground="ink"`, chrome K1, read in CSS) each cell only keeps a
 * paper rule, and the cost box its paper edge, so the ink halves do not sink
 * into the ink.
 */
export function Chips({
  chips,
  size,
  linkable = false,
  relationsLinkable = linkable,
  marks,
  state,
  uses,
  menu,
  nodes,
  align = 'start',
  as: Tag = 'div',
  className
}: {
  chips: ChipSet
  size: Size
  /** Traits may link (not inside a link or a clickable card). */
  linkable?: boolean
  /**
   * Relations may link: as traits by default; also where the form raises its
   * chips above a covering link (a Compact's `data-covered`), so a unit's
   * `GAME | Rust Run` opens the Game while the Compact opens the unit (C11).
   */
  relationsLinkable?: boolean
  /** The host's marks, first (a note, HOMEBREW, "Suggested"): one node per chip. */
  marks?: ReactNode
  /** The state slot after the cost (C8): a live reading, a condition, a quantity. */
  state?: ReactNode
  /** The uses slot. */
  uses?: ReactNode
  /** The last slot: the "⋯" menu, or ✕. */
  menu?: ReactNode
  /** The host's own chips of a class, after the model's of that class (a requirement, a relation). */
  nodes?: Partial<Record<ChipClass, ReactNode>>
  /** `end` packs the chips to the row's far end (a page's prose column). */
  align?: 'start' | 'end'
  /** A `span` where the strip sits in phrasing content (a Mini's pill, an index Compact's band). */
  as?: 'div' | 'span'
  className?: string
}) {
  const { stats, action } = splitStatLine(chips.facts)
  const rank = stats.filter(stat => stat.key === RANK_KEY)
  const measure = stats.filter(stat => stat.key !== RANK_KEY)
  const tags = (items: TagItem[] | undefined, key: string, links = linkable) =>
    items?.length ? [<Tags key={key} tags={items} linkable={links} size={size} />] : []
  // The model's chips by class, each node with how many chips it draws.
  const own: Record<ChipClass, { nodes: ReactNode[]; count: number }> = {
    mark: { nodes: [], count: 0 },
    rank: {
      nodes: rank.length ? [<Facts key="rank" cells={rank} size={size} linkable={linkable} />] : [],
      count: rank.length
    },
    measure: {
      nodes: measure.length
        ? [<Facts key="measure" cells={measure} size={size} linkable={linkable} />]
        : [],
      count: measure.length
    },
    economy: {
      nodes: [
        ...chips.durations.map(duration => {
          const cell = (
            <Stat
              key={duration}
              label={chips.shortDurations ? shortActionType(duration) : duration}
              size={size}
            />
          )
          const ref = linkable ? actionTypeRef(duration) : undefined
          return ref ? (
            <ChipLink key={duration} tag={{ key: duration, name: duration, ref }} linkable>
              {cell}
            </ChipLink>
          ) : (
            cell
          )
        }),
        ...(action.length
          ? [<Facts key="action" cells={action} size={size} linkable={linkable} />]
          : [])
      ],
      count: chips.durations.length + action.length
    },
    traits: { nodes: tags(chips.tags, 'traits'), count: chips.tags.length },
    relation: {
      nodes: tags(chips.relations, 'relations', relationsLinkable),
      count: chips.relations?.length ?? 0
    },
    cost: {
      nodes: chips.cost
        ? [<CostBox key="cost" cost={chips.cost} size={size} linkable={linkable} />]
        : [],
      count: chips.cost ? 1 : 0
    },
    state: { nodes: [], count: 0 },
    uses: { nodes: [], count: 0 },
    menu: { nodes: [], count: 0 }
  }
  const host: Partial<Record<ChipClass, ReactNode>> = {
    ...nodes,
    mark: marks ?? nodes?.mark,
    state: state ?? nodes?.state,
    uses: uses ?? nodes?.uses,
    menu: menu ?? nodes?.menu
  }
  const lanes = CHIP_CLASSES.map(cls => {
    // A host's node is one chip; a Fragment is its children, each a chip, so
    // the lanes before it count what it draws (a Compact's View and Unassign).
    const extra = chipNodes(host[cls])
    return { cls, nodes: [...own[cls].nodes, ...extra], count: own[cls].count + extra.length }
  })
  if (lanes.every(lane => lane.nodes.length === 0)) return null
  return (
    <Tag
      data-chip-group=""
      className={cn('su-chips', align === 'end' && 'su-chips--end', className)}
    >
      {lanes.map((lane, index) =>
        lane.nodes.length === 0 ? null : (
          <span
            key={lane.cls}
            className="su-chip-lane"
            data-chip-class={lane.cls}
            style={laneEnd(lanes.slice(index + 1).map(after => after.count))}
          >
            {lane.nodes}
          </span>
        )
      )}
    </Tag>
  )
}

/**
 * A host's nodes as its chips: arrays and Fragments opened, each child one
 * chip, its key prefixed with its Fragment's so two Fragments never collide.
 */
function chipNodes(node: ReactNode, prefix = ''): ReactNode[] {
  // Keyed here, not by `Children.toArray`, which has React warn for a host's
  // unkeyed array (Mini's `[quantity, state]`) though each chip gets a key.
  return (Array.isArray(node) ? node : [node]).flatMap((child: ReactNode, index) => {
    if (child === null || child === undefined || typeof child === 'boolean') return []
    if (Array.isArray(child)) return chipNodes(child, `${prefix}${index}/`)
    if (!isValidElement<{ children?: ReactNode }>(child)) return [child]
    const key = `${prefix}${child.key ?? index}`
    if (child.type === Fragment) return chipNodes(child.props.children, `${key}/`)
    return [cloneElement(child, { key })]
  })
}

/** How many chips follow a lane: where its own chips count from, from the strip's end. */
function laneEnd(after: readonly number[]): CSSVarStyle {
  return { '--su-lane-end': after.reduce((sum, n) => sum + n, 0) }
}

/**
 * A read cost ("2 EP") as the book prints it, the one chip that leads with its value: the ink pointy box
 * (`ActivationCost`), with a paper edge on an ink ground. Every form's read cost is this box,
 * last among its chips. Where chips link, it opens what it is paid in (`4 AP`,
 * Ability Points) as every other stat chip opens its rule (E27).
 */
function CostBox({ cost, size, linkable }: { cost: string; size: Size; linkable: boolean }) {
  const cell = costCell(cost)
  const box = (
    <ActivationCost
      cost={cell.value ?? cell.label}
      currency={cell.value ? cell.label : ''}
      size={size}
    />
  )
  const ref = linkable && cell.value ? costRef(cell.label) : undefined
  return ref ? (
    <ChipLink tag={{ key: 'cost', name: ref.name, param: cell.value, ref }} linkable>
      {box}
    </ChipLink>
  ) : (
    box
  )
}
